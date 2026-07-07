import { useGetStats } from "@workspace/api-client-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Users,
  PhoneCall,
  ShieldAlert,
  Fingerprint,
  Activity,
} from "lucide-react";
import { formatDate } from "@/lib/utils";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";
import { AppLayout } from "@/components/layout/AppLayout";

export default function Dashboard() {
  const { data: stats, isLoading, isError } = useGetStats();

  if (isLoading || !stats) {
    return (
      <AppLayout>
        <div className="space-y-6">
          <Skeleton className="h-10 w-64" />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {[...Array(4)].map((_, i) => (
              <Skeleton key={i} className="h-32" />
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Skeleton className="h-96 lg:col-span-2" />
            <Skeleton className="h-96" />
          </div>
        </div>
      </AppLayout>
    );
  }

  if (isError) {
    return (
      <AppLayout>
        <div className="p-6 border border-destructive bg-destructive/10 text-destructive font-mono">
          System error: Failed to fetch monitoring metrics. Check backend
          connection.
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-mono font-bold tracking-tight text-foreground uppercase">
            Ops Console
          </h1>
          <p className="text-muted-foreground font-mono mt-1">
            Real-time system overview and activity monitoring.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <Card className="border-t-2 border-t-primary">
            <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
              <CardTitle className="text-sm font-mono text-muted-foreground uppercase">
                Total Users
              </CardTitle>
              <Users className="h-4 w-4 text-primary" />
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-mono font-bold">
                {stats.totalUsers}
              </div>
              <p className="text-xs font-mono text-muted-foreground mt-1">
                {stats.activeUsers} active
              </p>
            </CardContent>
          </Card>

          <Card className="border-t-2 border-t-accent">
            <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
              <CardTitle className="text-sm font-mono text-muted-foreground uppercase">
                Active Protocols
              </CardTitle>
              <Fingerprint className="h-4 w-4 text-accent" />
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-mono font-bold">
                {stats.activeProtocols}
              </div>
              <p className="text-xs font-mono text-muted-foreground mt-1">
                Out of {stats.totalProtocols} total
              </p>
            </CardContent>
          </Card>

          <Card className="border-t-2 border-t-primary">
            <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
              <CardTitle className="text-sm font-mono text-muted-foreground uppercase">
                Calls Today
              </CardTitle>
              <PhoneCall className="h-4 w-4 text-primary" />
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-mono font-bold">
                {stats.callsToday}
              </div>
              <p className="text-xs font-mono text-muted-foreground mt-1">
                Total {stats.totalCalls} historically
              </p>
            </CardContent>
          </Card>

          <Card className="border-t-2 border-t-destructive">
            <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
              <CardTitle className="text-sm font-mono text-muted-foreground uppercase">
                Success Rate
              </CardTitle>
              <Activity className="h-4 w-4 text-destructive" />
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-mono font-bold">
                {stats.callsToday > 0
                  ? Math.round(
                      (stats.successfulCallsToday / stats.callsToday) * 100,
                    )
                  : 0}
                %
              </div>
              <p className="text-xs font-mono text-muted-foreground mt-1">
                {stats.failedCallsToday} failed today
              </p>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="font-mono uppercase flex items-center gap-2">
                <Activity className="h-4 w-4 text-primary" /> Recent Activity
                Feed
              </CardTitle>
            </CardHeader>
            <CardContent>
              {stats.recentActivity.length === 0 ? (
                <div className="text-center p-8 text-muted-foreground font-mono">
                  No recent activity detected.
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Timestamp</TableHead>
                      <TableHead>User</TableHead>
                      <TableHead>Protocol</TableHead>
                      <TableHead>Result</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {stats.recentActivity.map((log) => (
                      <TableRow key={log.id}>
                        <TableCell className="text-muted-foreground">
                          {formatDate(log.timestamp)}
                        </TableCell>
                        <TableCell>{log.username || "Unknown"}</TableCell>
                        <TableCell>{log.protocolCode || "-"}</TableCell>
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
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="font-mono uppercase flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-accent" /> Protocols by
                Role
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-[300px] w-full mt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={stats.protocolsByRole}
                    margin={{ top: 0, right: 0, bottom: 0, left: -20 }}
                  >
                    <XAxis
                      dataKey="role"
                      stroke="#888888"
                      fontSize={12}
                      tickLine={false}
                      axisLine={false}
                      fontFamily="Space Mono"
                    />
                    <YAxis
                      stroke="#888888"
                      fontSize={12}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(value) => `${value}`}
                      fontFamily="Space Mono"
                    />
                    <Tooltip
                      cursor={{ fill: "rgba(255, 255, 255, 0.05)" }}
                      contentStyle={{
                        backgroundColor: "hsl(var(--card))",
                        borderColor: "hsl(var(--border))",
                        borderRadius: 0,
                        fontFamily: "Space Mono",
                      }}
                    />
                    <Bar dataKey="count" radius={[0, 0, 0, 0]}>
                      {stats.protocolsByRole.map((entry, index) => (
                        <Cell
                          key={`cell-${index}`}
                          fill={
                            index % 2 === 0
                              ? "hsl(var(--primary))"
                              : "hsl(var(--accent))"
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </AppLayout>
  );
}
