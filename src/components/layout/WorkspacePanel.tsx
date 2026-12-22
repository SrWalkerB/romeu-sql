import { useState } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { DatabaseExplorer } from "@/components/DatabaseExplorer";
import { EmptyWorkspace } from "./EmptyWorkspace";
import { WorkspaceTabs } from "./WorkspaceTabs";
import { METRICS_TAB_ID, type WorkspaceTab, type WorkspaceTabStatePatch } from "@/domain/workspace/types";
import type { Connection } from "@/lib/useConnections";
import type { ForeignKeyNavigation } from "@/App";

interface WorkspacePanelProps {
  selectedConn: Connection | null;
  openTabs: WorkspaceTab[];
  activeTab: WorkspaceTab | null;
  activeTabId: string | null;
  openCreateTable: boolean;
  openCreateDatabase: boolean;
  onCreateConnection: () => void;
  onDisconnect: () => void;
  onTableSelected: (tableName: string | null) => void;
  onOpenDiagnosis: (tableName: string) => void;
  foreignKeyNavigation: ForeignKeyNavigation | null;
  onForeignKeyNavigate: (tableName: string, whereClause: string) => void;
  onSelectTab: (tabId: string | null) => void;
  onWorkspaceTabChange: (tabId: string, patch: WorkspaceTabStatePatch) => void;
  onCloseTab: (tabId: string) => void;
  onCloseAllTables: () => void;
  onCloseOtherTabs: (tabId: string) => void;
  onCloseTabsToRight: (tabId: string) => void;
  onModalOpened: () => void;
}

export function WorkspacePanel({
  selectedConn,
  openTabs,
  activeTab,
  activeTabId,
  openCreateTable,
  openCreateDatabase,
  onCreateConnection,
  onDisconnect,
  onTableSelected,
  onOpenDiagnosis,
  foreignKeyNavigation,
  onForeignKeyNavigate,
  onSelectTab,
  onWorkspaceTabChange,
  onCloseTab,
  onCloseAllTables,
  onCloseOtherTabs,
  onCloseTabsToRight,
  onModalOpened,
}: WorkspacePanelProps) {
  const [diagramOpen, setDiagramOpen] = useState(false);

  return (
    <section className="flex min-w-0 flex-1 flex-col bg-background">
      {selectedConn ? (
        <>
          <WorkspaceTabs
            tabs={openTabs}
            showMetrics={selectedConn.type === "postgres"}
            activeTabId={diagramOpen ? undefined : activeTabId}
            onSelect={(tabId) => {
              setDiagramOpen(false);
              onSelectTab(tabId);
            }}
            onClose={onCloseTab}
            onCloseAll={onCloseAllTables}
            onCloseOthers={onCloseOtherTabs}
            onCloseToRight={onCloseTabsToRight}
          />
          <DatabaseExplorer
            connection={selectedConn}
            onDisconnect={onDisconnect}
            openCreateOnMount={openCreateTable}
            openCreateDbOnMount={openCreateDatabase}
            workspaceTab={activeTab}
            isMetricsOpen={activeTabId === METRICS_TAB_ID && selectedConn.type === "postgres"}
            onOpenDiagnosis={onOpenDiagnosis}
            isDiagramOpen={diagramOpen}
            onDiagramOpenChange={setDiagramOpen}
            onTableSelected={onTableSelected}
            onWorkspaceTabChange={onWorkspaceTabChange}
            foreignKeyNavigation={foreignKeyNavigation}
            onForeignKeyNavigate={onForeignKeyNavigate}
            onModalOpened={onModalOpened}
          />
        </>
      ) : (
        <ScrollArea className="min-h-0 flex-1">
          <EmptyWorkspace onCreateConnection={onCreateConnection} />
        </ScrollArea>
      )}
    </section>
  );
}
