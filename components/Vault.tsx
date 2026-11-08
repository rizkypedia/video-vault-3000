'use client';
import { useState, useEffect, useCallback } from 'react';
import {
  ThemeProvider,
  createTheme,
  CssBaseline,
  AppBar,
  Toolbar,
  Typography,
  Button,
  Container,
  Box,
  Alert,
  CircularProgress,
} from '@mui/material';
import { request, subtitleFile } from '../api/client';
import type { User, Category, Movie, Library as LibraryData } from '../util/types';
import { AuthForm, ProfileForm } from './AccountForms';
import AdminPanel from './AdminPanel';
import { Library, MovieDetail } from './Library';
import Player from './Player';

const theme = createTheme({
  palette: { primary: { main: '#032541' }, secondary: { main: '#c88d47' } },
  typography: { fontFamily: 'Arial, sans-serif' },
  shape: { borderRadius: 12 },
});
const emptyLibrary: LibraryData = { movies: [], categories: [], roots: [] };

export default function Vault() {
  const [user, setUser] = useState<User | null>(null);
  const [setup, setSetup] = useState(false);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState('library');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [library, setLibrary] = useState<LibraryData>(emptyLibrary);
  const [category, setCategory] = useState<Category | null>(null);
  const [selected, setSelected] = useState<Movie | null>(null);
  const [session, setSession] = useState('');
  const [ready, setReady] = useState(false);
  const [subtitle, setSubtitle] = useState('');
  const [subError, setSubError] = useState('');
  const [converted, setConverted] = useState(false);

  const load = useCallback(async () => {
    setLibrary(await request<LibraryData>('library'));
  }, []);

  const signedOut = useCallback(() => {
    setUser(null);
    setSession('');
    setLibrary(emptyLibrary);
    setSelected(null);
    setCategory(null);
    setSubtitle('');
  }, []);

  const action = useCallback(async (fn: () => Promise<void>) => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    async function initialize() {
      try {
        const status = await request<{ setup: boolean }>('status');
        setSetup(status.setup);
        if (!status.setup) {
          const u = await request<User>('me');
          setUser(u);
          if (u.mustChange) {
            setPage('profile');
          } else {
            await load();
          }
        }
      } catch (e) {
        if ((e as Error).message !== 'Please log in') {
          setError((e as Error).message);
        }
      } finally {
        setLoading(false);
      }
    }

    void initialize();
    window.addEventListener('expired', signedOut);
    return () => window.removeEventListener('expired', signedOut);
  }, [load, signedOut]);

  useEffect(() => {
    if (!session) {
      return;
    }
    const timer = setInterval(() => {
      request<{ ready: boolean }>('playback?id=' + encodeURIComponent(session))
        .then((s) => setReady(s.ready))
        .catch((e) => {
          setError(e.message);
          setSession('');
          setPage('library');
        });
    }, 2000);
    const unload = () =>
      navigator.sendBeacon(
        '/api/stop',
        new Blob([JSON.stringify({ id: session })], { type: 'application/json' }),
      );
    window.addEventListener('pagehide', unload);
    return () => {
      clearInterval(timer);
      window.removeEventListener('pagehide', unload);
    };
  }, [session]);

  useEffect(
    () => () => {
      if (subtitle) {
        URL.revokeObjectURL(subtitle);
      }
    },
    [subtitle],
  );

  async function stop() {
    if (session) {
      await request('stop', { id: session });
    }
    setSession('');
    setSubtitle('');
    setPage('library');
  }

  async function navigate(destination: string) {
    await stop();
    setPage(destination);
    if (destination === 'library') {
      setSelected(null);
      setCategory(null);
      await load();
    }
  }

  async function play(forceConvert = false) {
    if (!selected) {
      return;
    }
    if (session) {
      await stop();
    }
    const s = await request<{ id: string; ready: boolean }>('play', {
      movie: selected.id,
      forceConvert,
    });
    setSession(s.id);
    setConverted(!s.ready);
    setReady(s.ready);
    setPage('play');
    setSubtitle('');
    setSubError('');
    try {
      setSubtitle((await subtitleFile(selected.id)) || '');
    } catch (e) {
      setSubError((e as Error).message);
    }
  }

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <AppBar position="static" elevation={0}>
          <Toolbar sx={{ gap: 1, flexWrap: 'wrap', py: 1 }}>
            <Typography variant="h6" sx={{ flexGrow: 1, fontWeight: 800 }}>
              Video Vault 3000
            </Typography>
            {user ? (
              <>
                {!user.mustChange && (
                  <Button color="inherit" onClick={() => action(() => navigate('library'))}>
                    Library
                  </Button>
                )}
                <Button color="inherit" onClick={() => action(() => navigate('profile'))}>
                  Profile
                </Button>
                {user.role === 'admin' && !user.mustChange && (
                  <Button color="inherit" onClick={() => action(() => navigate('admin'))}>
                    Admin
                  </Button>
                )}
                <Button
                  color="inherit"
                  onClick={() =>
                    action(async () => {
                      await stop();
                      await request('logout', {});
                      signedOut();
                    })
                  }
                >
                  Logout
                </Button>
              </>
            ) : (
              <Button color="inherit" href="/">
                Login
              </Button>
            )}
          </Toolbar>
        </AppBar>
        <Container sx={{ py: { xs: 3, md: 5 }, flex: 1 }}>
          {error && (
            <Alert severity="error" sx={{ mb: 3 }} onClose={() => setError('')}>
              {error}
            </Alert>
          )}
          {notice && <Alert sx={{ mb: 3 }}>{notice}</Alert>}
          {loading ? (
            <CircularProgress aria-label="Loading" />
          ) : !user ? (
            <AuthForm
              setup={setup}
              busy={busy}
              onSubmit={(data) =>
                action(async () => {
                  if (setup) {
                    await request('setup', data);
                    setSetup(false);
                    setNotice('Administrator created. Please sign in.');
                  } else {
                    await request('login', data);
                    const u = await request<User>('me');
                    setLibrary(emptyLibrary);
                    setSelected(null);
                    setCategory(null);
                    setUser(u);
                    setPage(u.mustChange ? 'profile' : 'library');
                    if (!u.mustChange) {
                      await load();
                    }
                  }
                })
              }
            />
          ) : page === 'profile' || user.mustChange ? (
            <ProfileForm
              user={user}
              busy={busy}
              onSubmit={(data) =>
                action(async () => {
                  const result = await request<{ relogin: boolean }>('me', data);
                  if (result.relogin) {
                    signedOut();
                    setNotice('Password changed. Please sign in again.');
                  } else {
                    setUser(await request<User>('me'));
                    setNotice('Profile saved.');
                  }
                })
              }
            />
          ) : page === 'admin' ? (
            <AdminPanel
              roots={library.roots}
              action={action}
              busy={busy}
              refresh={load}
              notify={setNotice}
            />
          ) : page === 'play' && session ? (
            <Player
              id={session}
              title={selected?.metadata.title || 'Movie'}
              ready={ready}
              subtitle={subtitle}
              subtitleError={subError}
              stop={() => action(stop)}
              error={setError}
              retry={() => {
                if (!converted) {
                  void action(() => play(true));
                } else {
                  setError(
                    'Playback failed. Stop and retry; check the source and browser support.',
                  );
                }
              }}
            />
          ) : selected ? (
            <MovieDetail
              movie={selected}
              rootLabel={library.roots.find((r) => r.id === selected.root)?.label || ''}
              busy={busy}
              back={() => setSelected(null)}
              play={() => action(() => play())}
            />
          ) : (
            <Library
              library={library}
              category={category}
              selectCategory={setCategory}
              selectMovie={setSelected}
            />
          )}
        </Container>
        <Box
          component="footer"
          sx={{ bgcolor: '#032541', color: 'white', p: 3, textAlign: 'center' }}
        >
          © {new Date().getFullYear()} Video Vault 3000
        </Box>
      </Box>
    </ThemeProvider>
  );
}
