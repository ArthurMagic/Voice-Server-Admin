import { useState } from "react";
import {
  useListUsers,
  useCreateUser,
  useUpdateUser,
  useDeleteUser,
  getListUsersQueryKey,
  getGetStatsQueryKey,
} from "@workspace/api-client-react";
import {
  User,
  UserInputRole,
  UserUpdateRole,
} from "@workspace/api-client-react/src/generated/api.schemas";
import { useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Plus, Search, MoreVertical, Edit, Trash2 } from "lucide-react";
import { formatDate } from "@/lib/utils";

const userSchema = z.object({
  username: z.string().min(1, "Username is required"),
  spokenUserId: z.string().min(1, "Spoken User ID is required"),
  password: z
    .string()
    .min(6, "Password must be at least 6 characters")
    .optional()
    .or(z.literal("")),
  role: z.enum(["admin", "support", "user"]),
  active: z.boolean().default(true),
});

type UserFormValues = z.infer<typeof userSchema>;

export default function UsersPage() {
  const [search, setSearch] = useState("");
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);

  const { data: users, isLoading } = useListUsers();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const createUser = useCreateUser();
  const updateUser = useUpdateUser();
  const deleteUser = useDeleteUser();

  const form = useForm<UserFormValues>({
    resolver: zodResolver(userSchema),
    defaultValues: {
      username: "",
      spokenUserId: "",
      password: "",
      role: "user",
      active: true,
    },
  });

  const onSubmit = (data: UserFormValues) => {
    if (editingUser) {
      const updateData: any = { ...data };
      if (!updateData.password) delete updateData.password;

      updateUser.mutate(
        { id: editingUser.id, data: updateData },
        {
          onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: getListUsersQueryKey() });
            queryClient.invalidateQueries({ queryKey: getGetStatsQueryKey() });
            toast({ title: "User updated successfully" });
            setEditingUser(null);
            form.reset();
          },
          onError: (err: any) => {
            toast({
              title: "Error updating user",
              description: err.error || "Unknown error",
              variant: "destructive",
            });
          },
        },
      );
    } else {
      if (!data.password) {
        toast({
          title: "Password required for new users",
          variant: "destructive",
        });
        return;
      }
      createUser.mutate(
        { data: data as any },
        {
          onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: getListUsersQueryKey() });
            queryClient.invalidateQueries({ queryKey: getGetStatsQueryKey() });
            toast({ title: "User created successfully" });
            setIsCreateOpen(false);
            form.reset();
          },
          onError: (err: any) => {
            toast({
              title: "Error creating user",
              description: err.error || "Unknown error",
              variant: "destructive",
            });
          },
        },
      );
    }
  };

  const handleDelete = (id: number) => {
    if (
      confirm(
        "Are you sure you want to delete this user? This cannot be undone.",
      )
    ) {
      deleteUser.mutate(
        { id },
        {
          onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: getListUsersQueryKey() });
            queryClient.invalidateQueries({ queryKey: getGetStatsQueryKey() });
            toast({ title: "User deleted" });
          },
        },
      );
    }
  };

  const openEdit = (user: User) => {
    setEditingUser(user);
    form.reset({
      username: user.username,
      spokenUserId: user.spokenUserId,
      password: "",
      role: user.role as any,
      active: user.active,
    });
  };

  const filteredUsers =
    users?.filter(
      (u) =>
        u.username.toLowerCase().includes(search.toLowerCase()) ||
        u.spokenUserId.toLowerCase().includes(search.toLowerCase()),
    ) || [];

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4">
          <div>
            <h1 className="text-3xl font-mono font-bold tracking-tight uppercase">
              User Directory
            </h1>
            <p className="text-muted-foreground font-mono mt-1">
              Manage personnel voice-auth access and permissions.
            </p>
          </div>

          <Dialog
            open={isCreateOpen}
            onOpenChange={(open) => {
              setIsCreateOpen(open);
              if (!open) {
                setEditingUser(null);
                form.reset();
              }
            }}
          >
            <DialogTrigger asChild>
              <Button className="font-mono rounded-none">
                <Plus className="mr-2 h-4 w-4" /> Add User
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[425px]">
              <DialogHeader>
                <DialogTitle className="font-mono uppercase tracking-wider text-xl">
                  {editingUser ? "Edit Profile" : "Register Personnel"}
                </DialogTitle>
              </DialogHeader>
              <Form {...form}>
                <form
                  onSubmit={form.handleSubmit(onSubmit)}
                  className="space-y-4 pt-4"
                >
                  <FormField
                    control={form.control}
                    name="username"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Username</FormLabel>
                        <FormControl>
                          <Input {...field} placeholder="jdoe" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="spokenUserId"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Spoken User ID (Auth Code)</FormLabel>
                        <FormControl>
                          <Input {...field} placeholder="johndoe123" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="password"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          {editingUser
                            ? "New Password (Optional)"
                            : "PIN / Password"}
                        </FormLabel>
                        <FormControl>
                          <Input
                            type="password"
                            {...field}
                            placeholder="******"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="role"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Access Level</FormLabel>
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
                  <FormField
                    control={form.control}
                    name="active"
                    render={({ field }) => (
                      <FormItem className="flex flex-row items-center justify-between rounded-none border p-4">
                        <div className="space-y-0.5">
                          <FormLabel className="text-base">
                            Account Status
                          </FormLabel>
                          <div className="text-xs text-muted-foreground font-mono">
                            Enable or disable login capability
                          </div>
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
                  <div className="pt-4 flex justify-end">
                    <Button
                      type="submit"
                      disabled={createUser.isPending || updateUser.isPending}
                    >
                      {editingUser ? "Save Changes" : "Create User"}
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
                placeholder="Search identifier..."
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
                <Skeleton className="h-10 w-full" />
              </div>
            ) : filteredUsers.length === 0 ? (
              <div className="p-12 text-center text-muted-foreground font-mono">
                No personnel records found.
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Identifier</TableHead>
                    <TableHead>Spoken ID</TableHead>
                    <TableHead>Level</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Created</TableHead>
                    <TableHead className="w-16"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredUsers.map((user) => (
                    <TableRow key={user.id}>
                      <TableCell className="font-bold">
                        {user.username}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {user.spokenUserId}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            user.role === "admin"
                              ? "destructive"
                              : user.role === "support"
                                ? "default"
                                : "secondary"
                          }
                        >
                          {user.role}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {user.active ? (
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
                      <TableCell className="text-muted-foreground text-xs">
                        {formatDate(user.createdAt)}
                      </TableCell>
                      <TableCell>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" className="h-8 w-8 p-0">
                              <MoreVertical className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem
                              onClick={() => {
                                setIsCreateOpen(true);
                                openEdit(user);
                              }}
                            >
                              <Edit className="mr-2 h-4 w-4" /> Edit Profile
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              className="text-destructive focus:bg-destructive focus:text-destructive-foreground"
                              onClick={() => handleDelete(user.id)}
                            >
                              <Trash2 className="mr-2 h-4 w-4" /> Terminate
                              Access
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
