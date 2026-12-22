use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use std::{
    path::{Path, PathBuf},
    process::{Command, Stdio},
};
use tauri::{
    utils::{config::BundleType, platform::bundle_type},
    AppHandle, Manager,
};
use tokio::{fs::File, io::AsyncWriteExt};

const RELEASES_API_URL: &str = "https://api.github.com/repos/srviniaviz/romeu-sql/releases/latest";
const RELEASES_URL: &str = "https://github.com/srviniaviz/romeu-sql/releases";

#[derive(Debug, Deserialize)]
struct GitHubRelease {
    tag_name: Option<String>,
    html_url: Option<String>,
    assets: Vec<GitHubAsset>,
}

#[derive(Debug, Deserialize)]
struct GitHubAsset {
    name: String,
    browser_download_url: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInstallResult {
    version: String,
    installer_path: String,
    release_url: String,
    /// True when the new version is already on disk and only a restart is missing.
    restart_required: bool,
}

/// How the running copy was installed, which decides the asset to download.
#[derive(Debug, PartialEq)]
enum InstallTarget {
    Windows,
    Rpm,
    Deb,
    AppImage(PathBuf),
}

impl InstallTarget {
    fn detect(app: &AppHandle) -> Result<Self, String> {
        if cfg!(windows) {
            return Ok(Self::Windows);
        }

        #[cfg(target_os = "linux")]
        let appimage = app.env().appimage.map(PathBuf::from);
        #[cfg(not(target_os = "linux"))]
        let appimage = {
            let _ = app;
            None
        };

        Self::from_bundle(bundle_type(), appimage).ok_or_else(|| {
            format!("This copy was not installed from a release package. Download the new version from {RELEASES_URL}")
        })
    }

    fn from_bundle(bundle: Option<BundleType>, appimage: Option<PathBuf>) -> Option<Self> {
        match bundle? {
            BundleType::Rpm => Some(Self::Rpm),
            BundleType::Deb => Some(Self::Deb),
            BundleType::AppImage => appimage.map(Self::AppImage),
            _ => None,
        }
    }

    fn asset_score(&self, name: &str, arch: &str) -> Option<i32> {
        let extension = match self {
            Self::Windows => return installer_score(name),
            Self::Rpm => ".rpm",
            Self::Deb => ".deb",
            Self::AppImage(_) => ".appimage",
        };
        let arch_names: &[&str] = match arch {
            "x86_64" => &["x86_64", "amd64"],
            "aarch64" => &["aarch64", "arm64"],
            _ => return None,
        };

        let lower = name.to_lowercase();
        (lower.ends_with(extension) && arch_names.iter().any(|arch| lower.contains(arch)))
            .then_some(100)
    }
}

fn installer_score(name: &str) -> Option<i32> {
    let lower = name.to_lowercase();
    if !(lower.contains("windows")
        || lower.contains("win")
        || lower.contains("x64")
        || lower.contains("setup"))
    {
        return None;
    }

    if lower.ends_with(".msi") {
        return Some(100);
    }

    if lower.ends_with(".exe") {
        return Some(90);
    }

    None
}

fn sanitize_filename(name: &str) -> String {
    name.chars()
        .map(|ch| match ch {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            _ => ch,
        })
        .collect()
}

fn download_dir(app: &AppHandle) -> Result<PathBuf, String> {
    // /tmp is shared between users on Linux, and these packages get installed as root.
    if cfg!(target_os = "linux") {
        return app
            .path()
            .app_cache_dir()
            .map(|dir| dir.join("updates"))
            .map_err(|error| error.to_string());
    }

    Ok(std::env::temp_dir().join("romeu-sql-updates"))
}

fn open_installer(path: &Path) -> Result<(), String> {
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_lowercase();

    if extension == "msi" {
        Command::new("msiexec")
            .args(["/i", path.to_string_lossy().as_ref()])
            .spawn()
            .map_err(|error| error.to_string())?;
        return Ok(());
    }

    Command::new(path)
        .spawn()
        .map_err(|error| error.to_string())?;
    Ok(())
}

/// The release packages are unsigned, so plain `rpm -U` is refused on RPM 6. The package
/// managers accept local files and also resolve new dependencies.
fn package_install_command(
    target: &InstallTarget,
    exists: impl Fn(&str) -> bool,
) -> Option<Vec<&'static str>> {
    let candidates: &[&[&'static str]] = match target {
        InstallTarget::Rpm => &[
            &["/usr/bin/dnf", "install", "-y"],
            &[
                "/usr/bin/zypper",
                "--non-interactive",
                "install",
                "--allow-unsigned-rpm",
            ],
        ],
        InstallTarget::Deb => &[&["/usr/bin/apt-get", "install", "-y"]],
        _ => &[],
    };

    candidates
        .iter()
        .find(|command| exists(command[0]))
        .map(|command| command.to_vec())
}

fn install_package(target: &InstallTarget, path: &Path) -> Result<(), String> {
    let command = package_install_command(target, |program| Path::new(program).exists())
        .ok_or_else(|| {
            format!("No supported package manager was found. Download the new version from {RELEASES_URL}")
        })?;

    let output = Command::new("pkexec")
        .args(command)
        .arg(path)
        .stdin(Stdio::null())
        .output()
        .map_err(|error| format!("Could not run pkexec: {error}"))?;

    if output.status.success() {
        return Ok(());
    }

    // pkexec exits with 126 when the user dismisses the password prompt.
    if output.status.code() == Some(126) {
        return Err("Administrator permission was not granted.".to_string());
    }

    let stderr = String::from_utf8_lossy(&output.stderr);
    let detail = stderr
        .lines()
        .map(str::trim)
        .rfind(|line| !line.is_empty())
        .unwrap_or("no details were reported");
    Err(format!(
        "The package manager failed ({}): {detail}",
        output.status
    ))
}

fn replace_appimage(download: &Path, target: &Path) -> Result<(), String> {
    // Stage next to the target so the final rename is atomic. The running copy keeps its inode.
    let mut staged = target.as_os_str().to_owned();
    staged.push(".update");
    let staged = PathBuf::from(staged);

    let result = std::fs::copy(download, &staged)
        .and_then(|_| std::fs::metadata(target))
        .and_then(|metadata| std::fs::set_permissions(&staged, metadata.permissions()))
        .and_then(|_| std::fs::rename(&staged, target));

    result.map_err(|error| {
        let _ = std::fs::remove_file(&staged);
        format!("Could not replace {}: {error}", target.display())
    })
}

/// Returns whether the app has to restart to pick up the new version.
fn install(target: &InstallTarget, path: &Path) -> Result<bool, String> {
    match target {
        InstallTarget::Windows => {
            open_installer(path)?;
            return Ok(false);
        }
        InstallTarget::Rpm | InstallTarget::Deb => install_package(target, path)?,
        InstallTarget::AppImage(current) => replace_appimage(path, current)?,
    }

    let _ = std::fs::remove_file(path);
    Ok(true)
}

#[tauri::command]
pub fn restart_app(app: AppHandle) {
    app.request_restart();
}

#[tauri::command]
pub async fn download_and_install_update(app: AppHandle) -> Result<UpdateInstallResult, String> {
    let target = InstallTarget::detect(&app)?;
    let client = reqwest::Client::new();
    let release = client
        .get(RELEASES_API_URL)
        .header(reqwest::header::ACCEPT, "application/vnd.github+json")
        .header(reqwest::header::USER_AGENT, "Romeu SQL")
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?
        .json::<GitHubRelease>()
        .await
        .map_err(|error| error.to_string())?;

    let asset = release
        .assets
        .iter()
        .filter_map(|asset| {
            target
                .asset_score(&asset.name, std::env::consts::ARCH)
                .map(|score| (score, asset))
        })
        .max_by_key(|(score, _)| *score)
        .map(|(_, asset)| asset)
        .ok_or_else(|| "The latest release has no installer for this system.".to_string())?;

    let path = download_dir(&app)?.join(sanitize_filename(&asset.name));
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|error| error.to_string())?;
    }

    let response = client
        .get(&asset.browser_download_url)
        .header(reqwest::header::USER_AGENT, "Romeu SQL")
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?;

    let mut file = File::create(&path)
        .await
        .map_err(|error| error.to_string())?;
    let mut stream = response.bytes_stream();

    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|error| error.to_string())?;
        file.write_all(&chunk)
            .await
            .map_err(|error| error.to_string())?;
    }

    file.flush().await.map_err(|error| error.to_string())?;
    drop(file);

    let installer = path.clone();
    let restart_required =
        tauri::async_runtime::spawn_blocking(move || install(&target, &installer))
            .await
            .map_err(|error| error.to_string())??;

    Ok(UpdateInstallResult {
        version: release.tag_name.unwrap_or_else(|| "latest".to_string()),
        installer_path: path.to_string_lossy().to_string(),
        release_url: release.html_url.unwrap_or_else(|| RELEASES_URL.to_string()),
        restart_required,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const ASSETS: [&str; 5] = [
        "Romeu.SQL-0.1.0-24-1.x86_64.rpm",
        "Romeu.SQL_0.1.0-24_amd64.AppImage",
        "Romeu.SQL_0.1.0-24_amd64.deb",
        "Romeu.SQL_0.1.0-24_x64-setup.exe",
        "Romeu.SQL_0.1.0-24_x64_en-US.msi",
    ];

    fn pick(target: InstallTarget, arch: &str) -> Option<&'static str> {
        ASSETS
            .into_iter()
            .filter_map(|name| target.asset_score(name, arch).map(|score| (score, name)))
            .max_by_key(|(score, _)| *score)
            .map(|(_, name)| name)
    }

    #[test]
    fn picks_the_asset_that_matches_the_installation() {
        assert_eq!(pick(InstallTarget::Rpm, "x86_64"), Some(ASSETS[0]));
        assert_eq!(
            pick(InstallTarget::AppImage("/a".into()), "x86_64"),
            Some(ASSETS[1])
        );
        assert_eq!(pick(InstallTarget::Deb, "x86_64"), Some(ASSETS[2]));
        assert_eq!(pick(InstallTarget::Windows, "x86_64"), Some(ASSETS[4]));
    }

    #[test]
    fn ignores_linux_packages_for_another_architecture() {
        assert_eq!(pick(InstallTarget::Rpm, "aarch64"), None);
        assert_eq!(pick(InstallTarget::Deb, "aarch64"), None);
    }

    #[test]
    fn detects_the_target_from_the_bundle_type() {
        let appimage = PathBuf::from("/home/me/romeu.AppImage");
        assert_eq!(
            InstallTarget::from_bundle(Some(BundleType::AppImage), Some(appimage.clone())),
            Some(InstallTarget::AppImage(appimage.clone()))
        );
        // APPIMAGE leaks into apps launched from another AppImage.
        assert_eq!(
            InstallTarget::from_bundle(Some(BundleType::Rpm), Some(appimage.clone())),
            Some(InstallTarget::Rpm)
        );
        assert_eq!(InstallTarget::from_bundle(None, Some(appimage)), None);
    }

    #[test]
    fn uses_the_package_manager_that_is_available() {
        let program = |target: &InstallTarget, available: &str| {
            package_install_command(target, |path| path == available).map(|command| command[0])
        };
        assert_eq!(
            program(&InstallTarget::Rpm, "/usr/bin/dnf"),
            Some("/usr/bin/dnf")
        );
        assert_eq!(
            program(&InstallTarget::Rpm, "/usr/bin/zypper"),
            Some("/usr/bin/zypper")
        );
        assert_eq!(
            program(&InstallTarget::Deb, "/usr/bin/apt-get"),
            Some("/usr/bin/apt-get")
        );
        assert_eq!(program(&InstallTarget::Deb, "/usr/bin/dnf"), None);
    }

    #[cfg(unix)]
    #[test]
    fn replaces_the_appimage_and_keeps_it_executable() {
        use std::os::unix::fs::PermissionsExt;

        let dir = std::env::temp_dir().join(format!("romeu-sql-appimage-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let download = dir.join("download");
        let current = dir.join("Romeu.AppImage");
        std::fs::write(&download, "new").unwrap();
        std::fs::write(&current, "old").unwrap();
        std::fs::set_permissions(&current, std::fs::Permissions::from_mode(0o755)).unwrap();

        replace_appimage(&download, &current).unwrap();

        assert_eq!(std::fs::read_to_string(&current).unwrap(), "new");
        let mode = std::fs::metadata(&current).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o755);
        assert!(!dir.join("Romeu.AppImage.update").exists());
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
