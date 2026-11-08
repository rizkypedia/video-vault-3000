'use client';
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  Card,
  CardActionArea,
  CardContent,
  Stack,
  Typography,
} from '@mui/material';
import type { Category, Library as LibraryData, Movie } from '../util/types';
import Artwork from './Artwork';

export function Library({
  library,
  category,
  selectCategory,
  selectMovie,
}: {
  library: LibraryData;
  category: Category | null;
  selectCategory: (c: Category | null) => void;
  selectMovie: (m: Movie) => void;
}) {
  const { movies, categories, roots } = library;
  const entries = category
    ? movies.filter((m) => m.root === category.root && m.category === category.name)
    : [];
  return (
    <>
      <Typography variant="overline" color="text.secondary">
        YOUR PRIVATE COLLECTION
      </Typography>
      <Typography variant="h3" sx={{ mb: 1 }}>
        {category ? category.name : 'Movie library'}
      </Typography>
      <Typography color="text.secondary" sx={{ mb: 4 }}>
        {category
          ? roots.find((r) => r.id === category.root)?.label
          : 'Choose a category and find your next movie.'}
      </Typography>
      {category && (
        <Button sx={{ mb: 2 }} onClick={() => selectCategory(null)}>
          ← All categories
        </Button>
      )}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: category
            ? 'repeat(auto-fill,minmax(150px,182px))'
            : 'repeat(auto-fill,minmax(min(250px,100%),1fr))',
          gap: 3,
        }}
      >
        {category
          ? entries.map((m) => (
              <Card key={m.id} variant="outlined">
                <CardActionArea onClick={() => selectMovie(m)}>
                  <Artwork
                    src={'/api/art?id=' + encodeURIComponent(m.id)}
                    title={m.metadata.title}
                    cover
                  />
                  <CardContent>
                    <Typography fontWeight={700}>{m.metadata.title}</Typography>
                    <Typography variant="body2">View movie →</Typography>
                  </CardContent>
                </CardActionArea>
              </Card>
            ))
          : categories.map((c) => (
              <Card key={c.id} variant="outlined">
                <CardActionArea onClick={() => selectCategory(c)}>
                  <Artwork
                    src={'/api/art?category=1&id=' + encodeURIComponent(c.id)}
                    title={c.name}
                  />
                  <CardContent>
                    <Typography variant="h5">{c.name}</Typography>
                    <Typography color="text.secondary">
                      {roots.find((r) => r.id === c.root)?.label}
                    </Typography>
                  </CardContent>
                </CardActionArea>
              </Card>
            ))}
      </Box>
      {(category ? !entries.length : !categories.length) && (
        <Alert sx={{ mt: 3 }}>
          {category
            ? 'No movies in this category.'
            : 'Your library is empty. An administrator can synchronize a configured root from Admin.'}
        </Alert>
      )}
    </>
  );
}

export function MovieDetail({
  movie,
  rootLabel,
  busy,
  back,
  play,
}: {
  movie: Movie;
  rootLabel: string;
  busy: boolean;
  back: () => void;
  play: () => void;
}) {
  return (
    <>
      <Button onClick={back}>← Back to movies</Button>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: 'minmax(220px,432px) 1fr' },
          gap: 4,
          mt: 2,
        }}
      >
        <ButtonBase
          aria-label={'Play ' + movie.metadata.title}
          disabled={busy}
          onClick={play}
          sx={{
            display: 'block',
            alignSelf: 'start',
            borderRadius: 2,
            overflow: 'hidden',
            width: '100%',
          }}
        >
          <Artwork
            src={'/api/art?id=' + encodeURIComponent(movie.id)}
            title={movie.metadata.title}
            cover
          />
        </ButtonBase>
        <Stack spacing={2}>
          <Typography variant="h3">{movie.metadata.title}</Typography>
          <Typography color="text.secondary">
            {rootLabel} / {movie.category}
          </Typography>
          <Button variant="contained" size="large" onClick={play} disabled={busy}>
            ▶ Play movie
          </Button>
          <Typography>{movie.metadata.plot}</Typography>
          {Object.entries(movie.metadata)
            .filter(([key]) => !['title', 'plot'].includes(key))
            .map(([key, value]) => (
              <Typography key={key}>
                <strong>{key[0].toUpperCase() + key.slice(1)}:</strong>{' '}
                {Array.isArray(value) ? value.join(', ') : value}
                {key === 'length' ? ' minutes' : ''}
              </Typography>
            ))}
        </Stack>
      </Box>
    </>
  );
}
