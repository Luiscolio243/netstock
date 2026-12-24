import { zodResolver } from '@hookform/resolvers/zod';
import { createUserSchema, ROLE_LABELS, ROLES, type CreateUserInput, type UserDto } from '@netstock/shared';
import { KeyRound, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Button, Card, Field, Input, Select, SkeletonRows } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { cn, formatDateTime } from '../../lib/format';
import { useBranches, useUserMutations, useUsers } from '../../lib/queries';
import { ListHead, USER_COLUMNS } from './AdminList';
import { DeleteButton, UsageNote } from './DeleteButton';

const errorMessage = (err: unknown) => (err instanceof ApiError ? err.message : 'Ocurrió un error');

function NewUserForm({ onDone }: { onDone: () => void }) {
  const { data: branches } = useBranches();
  const { create } = useUserMutations();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CreateUserInput>({
    resolver: zodResolver(createUserSchema),
    defaultValues: { role: 'TECHNICIAN', branchId: branches?.[0]?.id },
  });

  const submit = handleSubmit(async (data) => {
    try {
      await create.mutateAsync(data);
      toast.success(`Usuario ${data.username} creado`);
      onDone();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  });

  return (
    <form onSubmit={submit} className="space-y-3 rounded-md border border-border bg-surface-2 p-4" noValidate>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Usuario" htmlFor="u-username" error={errors.username?.message}>
          <Input id="u-username" autoCapitalize="none" autoComplete="off" {...register('username')} />
        </Field>
        <Field label="Nombre" htmlFor="u-name" error={errors.name?.message}>
          <Input id="u-name" {...register('name')} />
        </Field>
      </div>
      <Field label="Contraseña inicial" htmlFor="u-password" error={errors.password?.message}>
        <Input id="u-password" type="password" autoComplete="new-password" {...register('password')} />
      </Field>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Rol" htmlFor="u-role">
          <Select id="u-role" {...register('role')}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Sucursal" htmlFor="u-branch">
          <Select id="u-branch" {...register('branchId')}>
            {branches?.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="flex gap-2">
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancelar
        </Button>
        <Button type="submit" loading={isSubmitting} className="flex-1">
          Crear usuario
        </Button>
      </div>
    </form>
  );
}

function UserRow({ user, isSelf }: { user: UserDto; isSelf: boolean }) {
  const { update, remove } = useUserMutations();

  const run = async (body: Parameters<typeof update.mutateAsync>[0], ok: string) => {
    try {
      await update.mutateAsync(body);
      toast.success(ok);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const resetPassword = () => {
    const password = window.prompt(`Nueva contraseña para ${user.name} (mínimo 8 caracteres):`);
    if (!password) return;
    if (password.length < 8) return toast.error('La contraseña debe tener al menos 8 caracteres');
    void run({ id: user.id, password }, 'Contraseña actualizada; sus sesiones abiertas se cerraron');
  };

  const lastLogin = user.lastLoginAt ? formatDateTime(user.lastLoginAt) : 'Nunca ha entrado';

  return (
    <li className={cn('flex flex-wrap items-center gap-2 py-3 lg:grid lg:gap-4', USER_COLUMNS)}>
      <div className="min-w-0 basis-full lg:basis-auto">
        <p className={cn('font-medium', user.active ? 'text-text' : 'text-text-subtle line-through')}>
          {user.name} {isSelf && <span className="text-xs font-semibold text-brand">(tú)</span>}
        </p>
        <p className="truncate text-sm text-text-muted">
          @{user.username}
          <span className="lg:hidden">
            {' '}
            · {ROLE_LABELS[user.role]} · {user.branch?.name ?? 'Sin sucursal'}
          </span>
        </p>
        <p className="text-xs text-text-subtle lg:hidden">
          {user.lastLoginAt ? `Último acceso: ${lastLogin}` : lastLogin}
        </p>
        <UsageNote usage={user.usage} className="block" />
      </div>
      <div className={isSelf ? 'hidden text-sm text-text lg:block' : 'w-44 lg:w-auto'}>
        {isSelf ? (
          ROLE_LABELS[user.role]
        ) : (
          <Select
            aria-label={`Rol de ${user.name}`}
            value={user.role}
            onChange={(e) =>
              void run({ id: user.id, role: e.target.value as UserDto['role'] }, 'Rol actualizado')
            }
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </Select>
        )}
      </div>
      <div className="hidden min-w-0 truncate text-sm text-text lg:block">
        {user.branch?.name ?? 'Sin sucursal'}
      </div>
      <div className="hidden text-sm text-text-muted lg:block">{lastLogin}</div>
      <div className="flex items-center gap-1 lg:justify-end">
        <Button
          variant="ghost"
          size="icon"
          onClick={resetPassword}
          aria-label={`Cambiar contraseña de ${user.name}`}
          title="Cambiar contraseña"
        >
          <KeyRound className="size-4" />
        </Button>
        {!isSelf && (
          <>
            <Button
              variant="secondary"
              className="text-sm"
              onClick={() =>
                void run(
                  { id: user.id, active: !user.active },
                  user.active ? 'Usuario desactivado' : 'Usuario activado',
                )
              }
            >
              {user.active ? 'Desactivar' : 'Activar'}
            </Button>
            <DeleteButton
              usage={user.usage}
              iconOnly
              question={`¿Borrar el usuario ${user.name} (@${user.username})?`}
              done={`Usuario ${user.name} borrado`}
              onDelete={() => remove.mutateAsync(user.id)}
            />
          </>
        )}
      </div>
    </li>
  );
}

export function UsersAdmin() {
  const { user: me } = useAuth();
  const { data: users, isLoading } = useUsers();
  const [creating, setCreating] = useState(false);

  return (
    <Card className="space-y-4">
      <div className="flex min-h-11 items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Usuarios</h2>
        {!creating && (
          <Button variant="secondary" className="text-sm" onClick={() => setCreating(true)}>
            <UserPlus className="size-4" aria-hidden /> Nuevo
          </Button>
        )}
      </div>
      {creating && <NewUserForm onDone={() => setCreating(false)} />}
      {isLoading ? (
        <SkeletonRows rows={4} inset={false} />
      ) : (
        <div>
          <ListHead
            columns={USER_COLUMNS}
            labels={['Nombre', 'Rol', 'Sucursal', 'Último acceso', 'Acciones']}
          />
          <ul className="divide-y divide-border">
            {users?.map((u) => (
              <UserRow key={u.id} user={u} isSelf={u.id === me?.id} />
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
