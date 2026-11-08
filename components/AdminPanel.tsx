'use client';
import { useEffect, useState, useCallback } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { request } from '../api/client';
import type { Action, MediaRoot, User } from '../util/types';
import { FormField } from './AccountForms';

export default function AdminPanel({
  roots,
  action,
  busy,
  refresh,
  notify,
}: {
  roots: MediaRoot[];
  action: Action;
  busy: boolean;
  refresh: () => Promise<void>;
  notify: (message: string) => void;
}) {
  const [users, setUsers] = useState<User[]>([]);
  const [root, setRoot] = useState(roots[0]?.id || '');
  const [scope, setScope] = useState('');
  const [scan, setScan] = useState('');

  const reload = useCallback(async () => setUsers(await request<User[]>('admin/users')), []);

  useEffect(() => {
    void action(reload);
  }, [action, reload]);

  return (
    <Stack spacing={4}>
      <Typography variant="h3">Administration</Typography>
      <Card variant="outlined">
        <CardContent>
          <Typography variant="h5" gutterBottom>
            Synchronize library
          </Typography>
          <Stack spacing={2}>
            <FormControl>
              <InputLabel>Root</InputLabel>
              <Select
                value={root}
                label="Root"
                onChange={(e) => {
                  setRoot(e.target.value);
                  setScope('');
                }}
              >
                {roots.map((r) => (
                  <MenuItem key={r.id} value={r.id}>
                    {r.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <TextField
              label="Category folder (blank for entire root)"
              value={scope}
              onChange={(e) => setScope(e.target.value)}
            />
            <Button
              variant="contained"
              disabled={busy}
              onClick={() =>
                action(async () => {
                  setScan('Synchronizing…');
                  try {
                    const result = await request('admin/sync', { root, category: scope });
                    setScan(JSON.stringify(result, null, 2));
                    await refresh();
                  } catch (e) {
                    setScan('Failed: ' + (e as Error).message);
                    throw e;
                  }
                })
              }
            >
              Synchronize
            </Button>
            {scan && (
              <Box
                component="pre"
                role="status"
                sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
              >
                {scan}
              </Box>
            )}
          </Stack>
        </CardContent>
      </Card>
      <Typography variant="h5">Accounts</Typography>
      {users.map((u) => (
        <Card key={u.id} variant="outlined">
          <CardContent>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems="center">
              <Box sx={{ flex: 1 }}>
                <Typography fontWeight={700}>{u.username}</Typography>
                <Typography>{u.email}</Typography>
              </Box>
              <Select
                size="small"
                value={u.role}
                disabled={busy}
                inputProps={{ 'aria-label': 'Role for ' + u.username }}
                onChange={(e) =>
                  action(async () => {
                    await request('admin/users', {
                      action: 'role',
                      id: u.id,
                      role: e.target.value,
                    });
                    await reload();
                  })
                }
              >
                <MenuItem value="admin">Administrator</MenuItem>
                <MenuItem value="viewer">View only</MenuItem>
              </Select>
              <Button
                color="error"
                disabled={busy}
                onClick={() => {
                  if (window.confirm('Delete ' + u.username + '?')) {
                    void action(async () => {
                      await request('admin/users', { action: 'delete', id: u.id });
                      await reload();
                    });
                  }
                }}
              >
                Delete
              </Button>
            </Stack>
            <Stack
              component="form"
              direction={{ xs: 'column', sm: 'row' }}
              spacing={2}
              sx={{ mt: 2 }}
              onSubmit={(e) => {
                e.preventDefault();
                const data = Object.fromEntries(new FormData(e.currentTarget));
                void action(async () => {
                  await request('admin/users', { action: 'reset', id: u.id, ...data });
                  notify('Password reset. Existing sessions invalidated.');
                });
              }}
            >
              <FormField name="password" label="New initial password" type="password" />
              <Button type="submit" disabled={busy}>
                Reset password
              </Button>
            </Stack>
          </CardContent>
        </Card>
      ))}
      <Card variant="outlined">
        <CardContent>
          <Typography variant="h5" gutterBottom>
            Create account
          </Typography>
          <Stack
            spacing={2}
            component="form"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const data = Object.fromEntries(new FormData(form));
              void action(async () => {
                await request('admin/users', { action: 'create', ...data });
                await reload();
                form.reset();
              });
            }}
          >
            <FormField name="username" label="Username" />
            <FormField name="email" label="Email" type="email" />
            <FormField name="password" label="Initial password" type="password" />
            <Select
              name="role"
              defaultValue="viewer"
              inputProps={{ 'aria-label': 'New account role' }}
            >
              <MenuItem value="viewer">View only</MenuItem>
              <MenuItem value="admin">Administrator</MenuItem>
            </Select>
            <Button type="submit" variant="contained" disabled={busy}>
              Create account
            </Button>
          </Stack>
        </CardContent>
      </Card>
    </Stack>
  );
}
