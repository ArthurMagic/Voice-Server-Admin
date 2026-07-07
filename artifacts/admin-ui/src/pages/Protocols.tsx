import { useState } from "react";
import {
  useListProtocols,
  useCreateProtocol,
  useUpdateProtocol,
  useDeleteProtocol,
  getListProtocolsQueryKey,
  getGetStatsQueryKey,
} from "@workspace/api-client-react";
import { Protocol } from "@workspace/api-client-react/src/generated/api.schemas";
import { useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import {
  Plus,
  Search,
  MoreVertical,
  Edit,
  Trash2,
  Terminal,
} from "lucide-react";

const protocolSchema = z.object({
  code: z.string().min(1, "Code is required").max(10, "Keep code short"),
  name: z.string().min(1, "Name is required"),
  description: z.string().optional(),
  command: z.string().min(1, "Bash command is required"),
  roleRequired: z.enum(["admin", "support", "user"]),
  confirmationRequired: z.boolean().default(false),
  enabled: z.boolean().default(true),
});

type ProtocolFormValues = z.infer<typeof protocolSchema>;

export default function ProtocolsPage() {
  const [search, setSearch] = useState("");
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingProtocol, setEditingProtocol] = useState<Protocol | null>(null);

  const { data: protocols, isLoading } = useListProtocols();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const createProtocol = useCreateProtocol();
  const updateProtocol = useUpdateProtocol();
  const deleteProtocol = useDeleteProtocol();

  const form = useForm<ProtocolFormValues>({
    resolver: zodResolver(protocolSchema),
    defaultValues: {
      code: "",
      name: "",
      description: "",
      command: "",
      roleRequired: "admin",
      confirmationRequired: false,
      enabled: true,
    },
  });

  const onSubmit = (data: ProtocolFormValues) => {
    if (editingProtocol) {
      updateProtocol.mutate(
        { id: editingProtocol.id, data },
        {
          onSuccess: () => {
            queryClient.invalidateQueries({
              queryKey: getListProtocolsQueryKey(),
            });
            queryClient.invalidateQueries({ queryKey: getGetStatsQueryKey() });
            toast({ title: "Protocol updated successfully" });
            setEditingProtocol(null);
            setIsCreateOpen(false);
            form.reset();
          },
          onError: (err: any) => {
            toast({
              title: "Error updating protocol",
              description: err.error,
              variant: "destructive",
            });
          },
        },
      );
    } else {
      createProtocol.mutate(
        { data: data as any },
        {
          onSuccess: () => {
            queryClient.invalidateQueries({
              queryKey: getListProtocolsQueryKey(),
            });
            queryClient.invalidateQueries({ queryKey: getGetStatsQueryKey() });
            toast({ title: "Protocol created successfully" });
            setIsCreateOpen(false);
            form.reset();
          },
          onError: (err: any) => {
            toast({
              title: "Error creating protocol",
              description: err.error,
              variant: "destructive",
            });
          },
        },
      );
    }
  };

  const handleDelete = (id: number) => {
    if (
      confirm("Delete this protocol? Voice triggers will no longer execute it.")
    ) {
      deleteProtocol.mutate(
        { id },
        {
          onSuccess: () => {
            queryClient.invalidateQueries({
              queryKey: getListProtocolsQueryKey(),
            });
            queryClient.invalidateQueries({ queryKey: getGetStatsQueryKey() });
            toast({ title: "Protocol deleted" });
          },
        },
      );
    }
  };

  const openEdit = (p: Protocol) => {
    setEditingProtocol(p);
    form.reset({
      code: p.code,
      name: p.name,
      description: p.description,
      command: p.command,
      roleRequired: p.roleRequired as any,
      confirmationRequired: p.confirmationRequired,
      enabled: p.enabled,
    });
    setIsCreateOpen(true);
  };

  const filteredProtocols =
    protocols?.filter(
      (p) =>
        p.code.toLowerCase().includes(search.toLowerCase()) ||
        p.name.toLowerCase().includes(search.toLowerCase()),
    ) || [];

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4">
          <div>
            <h1 className="text-3xl font-mono font-bold tracking-tight uppercase">
              Command Protocols
            </h1>
            <p className="text-muted-foreground font-mono mt-1">
              Configure voice-triggered server actions.
            </p>
          </div>

          <Dialog
            open={isCreateOpen}
            onOpenChange={(open) => {
              setIsCreateOpen(open);
              if (!open) {
                setEditingProtocol(null);
                form.reset();
              }
            }}
          >
            <DialogTrigger asChild>
              <Button className="font-mono rounded-none bg-accent text-accent-foreground hover:bg-accent/90">
                <Plus className="mr-2 h-4 w-4" /> Define Protocol
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[550px]">
              <DialogHeader>
                <DialogTitle className="font-mono uppercase tracking-wider text-xl">
                  {editingProtocol ? "Edit Protocol" : "New Command Protocol"}
                </DialogTitle>
              </DialogHeader>
              <Form {...form}>
                <form
                  onSubmit={form.handleSubmit(onSubmit)}
                  className="space-y-4 pt-4"
                >
                  <div className="grid grid-cols-2 gap-4">
                    <FormField
                      control={form.control}
                      name="code"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Voice Code (e.g. ALPHA-1)</FormLabel>
                          <FormControl>
                            <Input {...field} placeholder="X37" />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="name"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Display Name</FormLabel>
                          <FormControl>
                            <Input {...field} placeholder="Restart Nginx" />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  <FormField
                    control={form.control}
                    name="description"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Description (Optional)</FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            placeholder="Restarts the main web proxy"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="command"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="flex items-center gap-2">
                          <Terminal className="h-4 w-4 text-primary" /> Server
                          Command
                        </FormLabel>
                        <FormControl>
                          <Input
                            className="font-mono text-primary bg-black"
                            {...field}
                            placeholder="systemctl restart nginx"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="roleRequired"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Minimum Role Required</FormLabel>
                        <Select
                          onValueChange={field.onChange}
                          defaultValue={field.value}
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Select role" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="admin">Administrator</SelectItem>
                            <SelectItem value="support">Support</SelectItem>
                            <SelectItem value="user">Standard User</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <div className="grid grid-cols-2 gap-4">
                    <FormField
                      control={form.control}
                      name="confirmationRequired"
                      render={({ field }) => (
                        <FormItem className="flex flex-row items-center justify-between rounded-none border p-3">
                          <div className="space-y-0.5">
                            <FormLabel>Require Confirm</FormLabel>
                          </div>
                          <FormControl>
                            <Switch
                              checked={field.value}
                              onCheckedChange={field.onChange}
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="enabled"
                      render={({ field }) => (
                        <FormItem className="flex flex-row items-center justify-between rounded-none border p-3">
                          <div className="space-y-0.5">
                            <FormLabel>Enabled</FormLabel>
                          </div>
                          <FormControl>
                            <Switch
                              checked={field.value}
                              onCheckedChange={field.onChange}
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                  </div>

                  <div className="pt-4 flex justify-end">
                    <Button
                      type="submit"
                      disabled={
                        createProtocol.isPending || updateProtocol.isPending
                      }
                    >
                      {editingProtocol ? "Update System" : "Register Protocol"}
                    </Button>
                  </div>
                </form>
              </Form>
            </DialogContent>
          </Dialog>
        </div>

        <Card>
          <CardHeader className="py-4 flex flex-row items-center justify-between border-b">
            <div className="relative w-72">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search protocols..."
                className="pl-9 bg-muted/50 border-none h-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {isLoading ? (
              <div className="p-8 space-y-4">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : filteredProtocols.length === 0 ? (
              <div className="p-12 text-center text-muted-foreground font-mono">
                No protocols configured.
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[100px]">Code</TableHead>
                    <TableHead>Command</TableHead>
                    <TableHead>Clearance</TableHead>
                    <TableHead>Flags</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="w-16"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredProtocols.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className="text-primary border-primary/30"
                        >
                          {p.code}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="font-bold">{p.name}</div>
                        <div
                          className="text-xs text-muted-foreground font-mono opacity-80 mt-1 truncate max-w-[200px]"
                          title={p.command}
                        >
                          $ {p.command}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            p.roleRequired === "admin"
                              ? "destructive"
                              : "secondary"
                          }
                        >
                          {p.roleRequired}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {p.confirmationRequired ? (
                          <Badge variant="outline" className="text-xs">
                            Confirm Req
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground text-xs">
                            -
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        {p.enabled ? (
                          <Badge variant="success">Active</Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="text-muted-foreground"
                          >
                            Disabled
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" className="h-8 w-8 p-0">
                              <MoreVertical className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => openEdit(p)}>
                              <Edit className="mr-2 h-4 w-4" /> Modify Protocol
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              className="text-destructive focus:bg-destructive"
                              onClick={() => handleDelete(p.id)}
                            >
                              <Trash2 className="mr-2 h-4 w-4" /> Delete
                              Protocol
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
