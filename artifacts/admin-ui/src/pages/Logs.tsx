import { useState } from "react";
import { useListLogs } from "@workspace/api-client-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatDate } from "@/lib/utils";
import {
  Terminal,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
  Activity,
} from "lucide-react";
import { Log } from "@workspace/api-client-react/src/generated/api.schemas";

export default function LogsPage() {
  const [offset, setOffset] = useState(0);
  const limit = 20;

  const { data, isLoading } = useListLogs({ limit, offset });
  const [selectedLog, setSelectedLog] = useState<Log | null>(null);

  const total = data?.total || 0;
  const items = data?.items || [];
  const hasMore = offset + limit < total;

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-mono font-bold tracking-tight uppercase">
            Audit Logs
          </h1>
          <p className="text-muted-foreground font-mono mt-1">
            Immutable record of all voice interaction events.
          </p>
        </div>

        <Card>
          <CardContent className="p-0">
            {isLoading ? (
              <div className="p-8 space-y-4">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : items.length === 0 ? (
              <div className="p-12 text-center text-muted-foreground font-mono flex flex-col items-center">
                <Activity className="h-8 w-8 mb-4 opacity-50" />
                No logs recorded yet.
              </div>
            ) : (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Timestamp</TableHead>
                      <TableHead>Caller ID</TableHead>
                      <TableHead>Resolved User</TableHead>
                      <TableHead>Protocol / Intent</TableHead>
                      <TableHead>Confidence</TableHead>
                      <TableHead>Result</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {items.map((log) => (
                      <TableRow
                        key={log.id}
                        className="cursor-pointer hover:bg-muted/80"
                        onClick={() => setSelectedLog(log)}
                      >
                        <TableCell className="text-muted-foreground">
                          {formatDate(log.timestamp)}
                        </TableCell>
                        <TableCell className="font-mono">
                          {log.callerId || "Unknown"}
                        </TableCell>
                        <TableCell>
                          {log.username ? (
                            <span className="font-bold">
                              {log.username}{" "}
                              <span className="text-xs text-muted-foreground font-normal">
                                ({log.role})
                              </span>
                            </span>
                          ) : (
                            <span className="text-muted-foreground italic">
                              Unidentified
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          {log.protocolCode ? (
                            <Badge
                              variant="outline"
                              className="border-primary/50 text-primary"
                            >
                              {log.protocolCode}
                            </Badge>
                          ) : (
                            <span className="text-muted-foreground italic max-w-[150px] truncate block">
                              "{log.recognizedText}"
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          {log.confidenceScore !== null &&
                          log.confidenceScore !== undefined ? (
                            <span
                              className={
                                log.confidenceScore < 0.7
                                  ? "text-destructive font-bold"
                                  : "text-muted-foreground"
                              }
                            >
                              {Math.round(log.confidenceScore * 100)}%
                            </span>
                          ) : (
                            "-"
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              log.result === "success"
                                ? "success"
                                : log.result === "failed" ||
                                    log.result === "denied"
                                  ? "destructive"
                                  : "secondary"
                            }
                          >
                            {log.result}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                <div className="flex items-center justify-between p-4 border-t">
                  <div className="text-sm text-muted-foreground font-mono">
                    Showing {offset + 1}-{Math.min(offset + limit, total)} of{" "}
                    {total} events
                  </div>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setOffset(Math.max(0, offset - limit))}
                      disabled={offset === 0}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setOffset(offset + limit)}
                      disabled={!hasMore}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog
        open={!!selectedLog}
        onOpenChange={(open) => !open && setSelectedLog(null)}
      >
        <DialogContent className="sm:max-w-[600px] font-mono">
          <DialogHeader>
            <DialogTitle className="uppercase tracking-wider flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-primary" /> Event Analysis
            </DialogTitle>
          </DialogHeader>
          {selectedLog && (
            <div className="space-y-6 pt-4">
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <div className="text-muted-foreground mb-1">Timestamp</div>
                  <div className="font-bold">
                    {formatDate(selectedLog.timestamp)}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground mb-1">Event Result</div>
                  <Badge
                    variant={
                      selectedLog.result === "success"
                        ? "success"
                        : selectedLog.result === "failed" ||
                            selectedLog.result === "denied"
                          ? "destructive"
                          : "secondary"
                    }
                  >
                    {selectedLog.result}
                  </Badge>
                </div>
                <div>
                  <div className="text-muted-foreground mb-1">Caller ID</div>
                  <div>{selectedLog.callerId || "Unknown/Hidden"}</div>
                </div>
                <div>
                  <div className="text-muted-foreground mb-1">
                    Resolved User
                  </div>
                  <div>
                    {selectedLog.username || "Unauthenticated"} (
                    {selectedLog.role || "N/A"})
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground mb-1">
                    Matched Protocol
                  </div>
                  <div>
                    {selectedLog.protocolCode ? (
                      <Badge variant="outline">
                        {selectedLog.protocolCode}
                      </Badge>
                    ) : (
                      "None"
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground mb-1">
                    AI Confidence
                  </div>
                  <div>
                    {selectedLog.confidenceScore
                      ? `${Math.round(selectedLog.confidenceScore * 100)}%`
                      : "N/A"}
                  </div>
                </div>
              </div>

              <div className="border border-border p-4 bg-muted/20">
                <div className="text-muted-foreground mb-2 text-xs uppercase tracking-wider flex items-center gap-2">
                  <Terminal className="h-3 w-3" /> Voice Recognition Transcript
                </div>
                <div className="italic text-foreground">
                  "{selectedLog.recognizedText || "No speech detected"}"
                </div>
              </div>

              {selectedLog.executedCommand && (
                <div className="border border-primary/30 p-4 bg-primary/5">
                  <div className="text-primary mb-2 text-xs uppercase tracking-wider flex items-center gap-2">
                    <Terminal className="h-3 w-3" /> Executed Command
                  </div>
                  <div className="font-mono text-sm break-all">
                    $ {selectedLog.executedCommand}
                  </div>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
