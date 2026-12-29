"use client";

import { useMemo, useState, useTransition } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { APP_ROLES, type AppRole } from "@/lib/roles";
import {
  changeRoleAction,
  createUserAction,
  disableUserAction,
  enableUserAction,
  resetAuthenticatorAction,
  resetPasswordAction,
} from "../actions";

export type AdminUserView = {
  id: string;
  name: string;
  email: string;
  role: AppRole;
  banned: boolean;
  mustChangePassword: boolean;
  twoFactorEnabled: boolean;
  lastLoginLabel: string;
};

const ROLE_LABELS: Record<AppRole, string> = {
  admin: "Admin",
  manager: "Manager",
  accountant: "Accountant",
};

const LAST_ADMIN_HELP =
  "This is the last active admin. At least one admin must stay able to sign in, manage users, and recover access if someone loses a phone or password.";

type ConfirmState =
  | { kind: "role"; user: AdminUserView; role: AppRole }
  | { kind: "disable"; user: AdminUserView }
  | { kind: "enable"; user: AdminUserView }
  | { kind: "password"; user: AdminUserView }
  | { kind: "authenticator"; user: AdminUserView }
  | null;

export function UsersPanel({ users }: { users: AdminUserView[] }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AppRole>("manager");
  const [confirm, setConfirm] = useState<ConfirmState>(null);
  const [secret, setSecret] = useState<{ name: string; password: string } | null>(
    null,
  );
  const [copied, setCopied] = useState(false);

  const activeAdmins = useMemo(
    () => users.filter((user) => user.role === "admin" && !user.banned).length,
    [users],
  );

  function isLastAdmin(user: AdminUserView) {
    return user.role === "admin" && !user.banned && activeAdmins <= 1;
  }

  function run(action: () => Promise<{ ok: boolean; error?: string; temporaryPassword?: string; userName?: string }>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        setError(result.error ?? "The change could not be saved.");
        return;
      }
      setConfirm(null);
      setAddOpen(false);
      if (result.temporaryPassword) {
        setCopied(false);
        setSecret({
          name: result.userName ?? "the user",
          password: result.temporaryPassword,
        });
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-heading text-xl font-semibold">Users</h2>
          <p className="text-sm text-muted-foreground">
            Add people, change roles, and restore access when someone is locked out.
          </p>
        </div>
        <Button type="button" onClick={() => setAddOpen(true)}>
          Add user
        </Button>
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Could not save</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {activeAdmins <= 1 ? (
        <Alert>
          <AlertTitle>One active admin</AlertTitle>
          <AlertDescription>{LAST_ADMIN_HELP}</AlertDescription>
        </Alert>
      ) : null}

      {users.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>No users yet</EmptyTitle>
            <EmptyDescription>
              Add the first person who should sign in besides the current admin.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <div className="grid gap-3 md:hidden">
            {users.map((user) => (
              <UserCard
                key={user.id}
                user={user}
                lastAdmin={isLastAdmin(user)}
                pending={pending}
                onRole={(next) => setConfirm({ kind: "role", user, role: next })}
                onDisable={() => setConfirm({ kind: "disable", user })}
                onEnable={() => setConfirm({ kind: "enable", user })}
                onPassword={() => setConfirm({ kind: "password", user })}
                onAuthenticator={() => setConfirm({ kind: "authenticator", user })}
              />
            ))}
          </div>
          <div className="hidden md:block">
            <Table className="table-fixed">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[22%]">Name</TableHead>
                  <TableHead className="w-[12%]">Role</TableHead>
                  <TableHead className="w-[16%]">Status</TableHead>
                  <TableHead className="w-[10%]">Two-factor</TableHead>
                  <TableHead className="w-[16%]">Last login</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell>
                      <div className="font-medium">{user.name}</div>
                      <div className="text-muted-foreground">{user.email}</div>
                    </TableCell>
                    <TableCell>{ROLE_LABELS[user.role]}</TableCell>
                    <TableCell>
                      <StatusBadge user={user} />
                    </TableCell>
                    <TableCell>
                      {user.twoFactorEnabled ? "On" : "Off"}
                    </TableCell>
                    <TableCell>
                      {user.lastLoginLabel}
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      <UserActions
                        user={user}
                        lastAdmin={isLastAdmin(user)}
                        pending={pending}
                        onRole={(next) => setConfirm({ kind: "role", user, role: next })}
                        onDisable={() => setConfirm({ kind: "disable", user })}
                        onEnable={() => setConfirm({ kind: "enable", user })}
                        onPassword={() => setConfirm({ kind: "password", user })}
                        onAuthenticator={() =>
                          setConfirm({ kind: "authenticator", user })
                        }
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add user</DialogTitle>
            <DialogDescription>
              A temporary password is created and shown once. The person must change
              it at first sign-in.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="new-user-name">Name</Label>
              <Input
                id="new-user-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="new-user-email">Email</Label>
              <Input
                id="new-user-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Role</Label>
              <Select
                value={role}
                onValueChange={(value) => {
                  if (value && APP_ROLES.includes(value as AppRole)) {
                    setRole(value as AppRole);
                  }
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {APP_ROLES.map((item) => (
                    <SelectItem key={item} value={item}>
                      {ROLE_LABELS[item]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={pending}
              onClick={() =>
                run(() => createUserAction({ name, email, role }))
              }
            >
              Create user
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{confirmTitle(confirm)}</DialogTitle>
            <DialogDescription>{confirmDescription(confirm)}</DialogDescription>
          </DialogHeader>
          {confirm &&
          (confirm.kind === "disable" || confirm.kind === "role") &&
          isLastAdmin(confirm.user) ? (
            <p className="text-sm">{LAST_ADMIN_HELP}</p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant={confirm?.kind === "disable" ? "destructive" : "default"}
              disabled={
                pending ||
                Boolean(
                  confirm &&
                    (confirm.kind === "disable" || confirm.kind === "role") &&
                    isLastAdmin(confirm.user) &&
                    (confirm.kind === "disable" || confirm.role !== "admin"),
                )
              }
              onClick={() => {
                if (!confirm) return;
                if (confirm.kind === "role") {
                  run(() =>
                    changeRoleAction({ userId: confirm.user.id, role: confirm.role }),
                  );
                } else if (confirm.kind === "disable") {
                  run(() => disableUserAction(confirm.user.id));
                } else if (confirm.kind === "enable") {
                  run(() => enableUserAction(confirm.user.id));
                } else if (confirm.kind === "password") {
                  run(() => resetPasswordAction(confirm.user.id));
                } else {
                  run(() => resetAuthenticatorAction(confirm.user.id));
                }
              }}
            >
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={secret !== null} onOpenChange={(open) => !open && setSecret(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Temporary password</DialogTitle>
            <DialogDescription>
              Copy this password for {secret?.name}. It will not be shown again.
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2">
            <Input readOnly value={secret?.password ?? ""} />
            <Button
              type="button"
              variant="outline"
              onClick={async () => {
                if (!secret) return;
                await navigator.clipboard.writeText(secret.password);
                setCopied(true);
              }}
            >
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <DialogFooter>
            <Button type="button" onClick={() => setSecret(null)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StatusBadge({ user }: { user: AdminUserView }) {
  if (user.banned) {
    return <Badge variant="destructive">Disabled</Badge>;
  }
  if (user.mustChangePassword) {
    return <Badge variant="secondary">Must change password</Badge>;
  }
  return <Badge variant="outline">Active</Badge>;
}

function UserCard({
  user,
  lastAdmin,
  pending,
  onRole,
  onDisable,
  onEnable,
  onPassword,
  onAuthenticator,
}: {
  user: AdminUserView;
  lastAdmin: boolean;
  pending: boolean;
  onRole: (role: AppRole) => void;
  onDisable: () => void;
  onEnable: () => void;
  onPassword: () => void;
  onAuthenticator: () => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{user.name}</CardTitle>
        <CardDescription>{user.email}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-2">
        <p className="text-sm">Role: {ROLE_LABELS[user.role]}</p>
        <div className="flex items-center gap-2 text-sm">
          Status: <StatusBadge user={user} />
        </div>
        <p className="text-sm">Two-factor: {user.twoFactorEnabled ? "On" : "Off"}</p>
        <p className="text-sm">
          Last login: {user.lastLoginLabel}
        </p>
        {lastAdmin ? <p className="text-sm text-muted-foreground">{LAST_ADMIN_HELP}</p> : null}
        <UserActions
          user={user}
          lastAdmin={lastAdmin}
          pending={pending}
          onRole={onRole}
          onDisable={onDisable}
          onEnable={onEnable}
          onPassword={onPassword}
          onAuthenticator={onAuthenticator}
        />
      </CardContent>
    </Card>
  );
}

function UserActions({
  user,
  lastAdmin,
  pending,
  onRole,
  onDisable,
  onEnable,
  onPassword,
  onAuthenticator,
}: {
  user: AdminUserView;
  lastAdmin: boolean;
  pending: boolean;
  onRole: (role: AppRole) => void;
  onDisable: () => void;
  onEnable: () => void;
  onPassword: () => void;
  onAuthenticator: () => void;
}) {
  return (
    <div className="flex min-w-0 flex-col items-start gap-2">
      <Select
        value={user.role}
        disabled={pending}
        onValueChange={(value) => {
          if (value && value !== user.role && APP_ROLES.includes(value as AppRole)) {
            onRole(value as AppRole);
          }
        }}
      >
        <SelectTrigger className="w-full max-w-40">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {APP_ROLES.map((item) => (
            <SelectItem key={item} value={item} disabled={lastAdmin && item !== "admin"}>
              {ROLE_LABELS[item]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div className="flex flex-wrap gap-1.5">
        {user.banned ? (
          <Button type="button" size="sm" variant="outline" disabled={pending} onClick={onEnable}>
            Enable
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="destructive"
            disabled={pending || lastAdmin}
            onClick={onDisable}
          >
            Disable
          </Button>
        )}
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={onPassword}>
          Reset password
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending || !user.twoFactorEnabled}
          onClick={onAuthenticator}
        >
          Reset authenticator
        </Button>
      </div>
    </div>
  );
}

function confirmTitle(confirm: ConfirmState): string {
  switch (confirm?.kind) {
    case "role":
      return "Change role?";
    case "disable":
      return "Disable access?";
    case "enable":
      return "Enable access?";
    case "password":
      return "Reset password?";
    case "authenticator":
      return "Reset authenticator?";
    default:
      return "Confirm";
  }
}

function confirmDescription(confirm: ConfirmState): string {
  if (!confirm) return "";
  const name = confirm.user.name;
  switch (confirm.kind) {
    case "role":
      return `${name} will become ${ROLE_LABELS[confirm.role]}. Their current sign-in stays open, but the new role applies on the next request.`;
    case "disable":
      return `${name} will be signed out immediately and cannot sign in until an admin enables the account again.`;
    case "enable":
      return `${name} will be able to sign in again with their current password.`;
    case "password":
      return `${name} will be signed out. A new temporary password is shown once, and they must change it at the next sign-in.`;
    case "authenticator":
      return `${name} will be signed out. Their authenticator and backup codes are removed. An admin must set up two-factor again at the next sign-in.`;
  }
}
