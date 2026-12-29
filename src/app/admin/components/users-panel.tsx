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
import { useI18n } from "@/i18n/client";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/text";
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

type ConfirmState =
  | { kind: "role"; user: AdminUserView; role: AppRole }
  | { kind: "disable"; user: AdminUserView }
  | { kind: "enable"; user: AdminUserView }
  | { kind: "password"; user: AdminUserView }
  | { kind: "authenticator"; user: AdminUserView }
  | null;

export function UsersPanel({ users }: { users: AdminUserView[] }) {
  const { t } = useI18n();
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
        setError(result.error ?? t.errors.changeNotSaved);
        return;
      }
      closeDialog();
      if (result.temporaryPassword) {
        setCopied(false);
        setSecret({
          name: result.userName ?? "",
          password: result.temporaryPassword,
        });
      }
    });
  }

  function closeDialog() {
    setAddOpen(false);
    setConfirm(null);
    setError(null);
  }

  const errorAlert = error ? (
    <Alert variant="destructive">
      <AlertTitle>{t.common.couldNotSave}</AlertTitle>
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  ) : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-heading text-xl font-semibold">{t.admin.users}</h2>
          <p className="text-sm text-muted-foreground">
            {t.users.description}
          </p>
        </div>
        <Button type="button" onClick={() => setAddOpen(true)}>
          {t.users.add}
        </Button>
      </div>

      {activeAdmins <= 1 ? (
        <Alert>
          <AlertTitle>{t.users.lastAdminTitle}</AlertTitle>
          <AlertDescription>{t.users.lastAdminHelp}</AlertDescription>
        </Alert>
      ) : null}

      {users.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>{t.users.emptyTitle}</EmptyTitle>
            <EmptyDescription>
              {t.users.empty}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <div className="grid gap-3 xl:hidden">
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
          <div className="hidden xl:block">
            <Table className="table-fixed">
              <TableHeader>
                <TableRow className="[&>th]:whitespace-normal">
                  <TableHead className="w-[22%]">{t.users.name}</TableHead>
                  <TableHead className="w-[12%]">{t.users.role}</TableHead>
                  <TableHead className="w-[16%]">{t.users.status}</TableHead>
                  <TableHead className="w-[10%]">{t.users.twoFactor}</TableHead>
                  <TableHead className="w-[16%]">{t.users.lastLogin}</TableHead>
                  <TableHead>{t.users.actions}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell>
                      <div className="font-medium">{user.name}</div>
                      <div className="text-muted-foreground">{user.email}</div>
                    </TableCell>
                    <TableCell>{t.roles[user.role]}</TableCell>
                    <TableCell>
                      <StatusBadge user={user} />
                    </TableCell>
                    <TableCell>
                      {user.twoFactorEnabled ? t.users.on : t.users.off}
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

      <Dialog open={addOpen} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.users.add}</DialogTitle>
            <DialogDescription>
              {t.users.addHelp}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="new-user-name">{t.users.name}</Label>
              <Input
                id="new-user-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="new-user-email">{t.users.email}</Label>
              <Input
                id="new-user-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="new-user-role">{t.users.role}</Label>
              <Select
                items={t.roles}
                value={role}
                onValueChange={(value) => {
                  if (value && APP_ROLES.includes(value as AppRole)) {
                    setRole(value as AppRole);
                  }
                }}
              >
                <SelectTrigger id="new-user-role" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {APP_ROLES.map((item) => (
                    <SelectItem key={item} value={item}>
                      {t.roles[item]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {errorAlert}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={closeDialog}>
              {t.common.cancel}
            </Button>
            <Button
              type="button"
              disabled={pending}
              onClick={() =>
                run(() => createUserAction({ name, email, role }))
              }
            >
              {t.users.create}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirm !== null} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{confirmTitle(t, confirm)}</DialogTitle>
            <DialogDescription>{confirmDescription(t, confirm)}</DialogDescription>
          </DialogHeader>
          {confirm &&
          (confirm.kind === "disable" || confirm.kind === "role") &&
          isLastAdmin(confirm.user) ? (
            <p className="text-sm">{t.users.lastAdminHelp}</p>
          ) : null}
          {errorAlert}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={closeDialog}>
              {t.common.cancel}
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
              {t.common.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={secret !== null} onOpenChange={(open) => !open && setSecret(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.users.secretTitle}</DialogTitle>
            <DialogDescription>
              {fill(t.users.secretHelp, { name: secret?.name ?? "" })}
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
              {copied ? t.common.copied : t.common.copy}
            </Button>
          </div>
          <DialogFooter>
            <Button type="button" onClick={() => setSecret(null)}>
              {t.common.done}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StatusBadge({ user }: { user: AdminUserView }) {
  const { t } = useI18n();
  if (user.banned) {
    return <Badge variant="destructive">{t.users.disabled}</Badge>;
  }
  if (user.mustChangePassword) {
    return <Badge variant="secondary">{t.users.mustChangePassword}</Badge>;
  }
  return <Badge variant="outline">{t.users.active}</Badge>;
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
  const { t } = useI18n();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{user.name}</CardTitle>
        <CardDescription>{user.email}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-2">
        <p className="text-sm">{t.users.role}: {t.roles[user.role]}</p>
        <div className="flex items-center gap-2 text-sm">
          {t.users.status}: <StatusBadge user={user} />
        </div>
        <p className="text-sm">{t.users.twoFactor}: {user.twoFactorEnabled ? t.users.on : t.users.off}</p>
        <p className="text-sm">
          {t.users.lastLogin}: {user.lastLoginLabel}
        </p>
        {lastAdmin ? <p className="text-sm text-muted-foreground">{t.users.lastAdminHelp}</p> : null}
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
  const { t } = useI18n();
  return (
    <div className="flex min-w-0 flex-col items-start gap-2">
      <Select
        items={t.roles}
        value={user.role}
        disabled={pending}
        onValueChange={(value) => {
          if (value && value !== user.role && APP_ROLES.includes(value as AppRole)) {
            onRole(value as AppRole);
          }
        }}
      >
        <SelectTrigger aria-label={t.users.role} className="w-full max-w-44">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {APP_ROLES.map((item) => (
            <SelectItem key={item} value={item} disabled={lastAdmin && item !== "admin"}>
              {t.roles[item]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <div className="flex flex-wrap gap-1.5">
        {user.banned ? (
          <Button type="button" size="sm" variant="outline" disabled={pending} onClick={onEnable}>
            {t.users.enable}
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="destructive"
            disabled={pending || lastAdmin}
            onClick={onDisable}
          >
            {t.users.disable}
          </Button>
        )}
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={onPassword}>
          {t.users.resetPassword}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending || !user.twoFactorEnabled}
          onClick={onAuthenticator}
        >
          {t.users.resetAuthenticator}
        </Button>
      </div>
    </div>
  );
}

function confirmTitle(t: Dictionary, confirm: ConfirmState): string {
  switch (confirm?.kind) {
    case "role":
      return t.users.roleTitle;
    case "disable":
      return t.users.disableTitle;
    case "enable":
      return t.users.enableTitle;
    case "password":
      return t.users.passwordTitle;
    case "authenticator":
      return t.users.authenticatorTitle;
    default:
      return t.common.confirm;
  }
}

function confirmDescription(t: Dictionary, confirm: ConfirmState): string {
  if (!confirm) return "";
  const name = confirm.user.name;
  switch (confirm.kind) {
    case "role":
      return fill(t.users.roleHelp, { name, role: t.roles[confirm.role] });
    case "disable":
      return fill(t.users.disableHelp, { name });
    case "enable":
      return fill(t.users.enableHelp, { name });
    case "password":
      return fill(t.users.passwordHelp, { name });
    case "authenticator":
      return fill(t.users.authenticatorHelp, { name });
  }
}
