'use client';
import { Alert, Box, Button, Stack, TextField, Typography } from '@mui/material';
import type { User } from '../util/types';

export function FormField({
  name,
  label,
  type = 'text',
  value,
  required = true,
}: {
  name: string;
  label: string;
  type?: string;
  value?: string;
  required?: boolean;
}) {
  return (
    <TextField
      name={name}
      label={label}
      type={type}
      defaultValue={value}
      required={required}
      fullWidth
      inputProps={type === 'password' ? { minLength: 12, maxLength: 256 } : undefined}
    />
  );
}

export function AuthForm({
  setup,
  busy,
  onSubmit,
}: {
  setup: boolean;
  busy: boolean;
  onSubmit: (data: Record<string, FormDataEntryValue>) => void;
}) {
  return (
    <Box sx={{ maxWidth: 440, mx: 'auto', mt: 5 }}>
      <Typography variant="h3" gutterBottom>
        {setup ? 'Welcome to your vault' : 'Welcome back'}
      </Typography>
      <Typography color="text.secondary" sx={{ mb: 3 }}>
        {setup
          ? 'Choose your first administrator credentials.'
          : 'Sign in to explore your collection.'}
      </Typography>
      <Stack
        spacing={2}
        component="form"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(Object.fromEntries(new FormData(e.currentTarget)));
        }}
      >
        <FormField name="username" label="Username" />
        {setup && <FormField name="email" label="Email" type="email" />}
        <FormField name="password" label="Password" type="password" />
        <Button variant="contained" type="submit" disabled={busy}>
          {setup ? 'Create administrator' : 'Login'}
        </Button>
      </Stack>
    </Box>
  );
}

export function ProfileForm({
  user,
  busy,
  onSubmit,
}: {
  user: User;
  busy: boolean;
  onSubmit: (data: Record<string, FormDataEntryValue>) => void;
}) {
  return (
    <Box sx={{ maxWidth: 520, mx: 'auto' }}>
      <Typography variant="h3" gutterBottom>
        Profile
      </Typography>
      {!!user.mustChange && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Change your initial password before opening the library.
        </Alert>
      )}
      <Stack
        spacing={2}
        component="form"
        key={user.id}
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(Object.fromEntries(new FormData(e.currentTarget)));
        }}
      >
        <FormField name="username" label="Username" value={user.username} />
        <FormField name="email" label="Email" type="email" value={user.email} />
        <FormField name="currentPassword" label="Current password" type="password" />
        <FormField
          name="password"
          label={user.mustChange ? 'New password' : 'New password (optional)'}
          type="password"
          required={!!user.mustChange}
        />
        <Button type="submit" variant="contained" disabled={busy}>
          Save profile
        </Button>
      </Stack>
    </Box>
  );
}
