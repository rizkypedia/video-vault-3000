'use client';
import { useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  MenuItem,
  Select,
  Stack,
  Typography,
} from '@mui/material';

export default function Player({
  id,
  title,
  ready,
  subtitle,
  subtitleError,
  stop,
  error,
  retry,
}: {
  id: string;
  title: string;
  ready: boolean;
  subtitle: string;
  subtitleError: string;
  stop: () => void;
  error: (message: string) => void;
  retry: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [size, setSize] = useState('100%');
  return (
    <Stack spacing={2}>
      <Typography variant="h4">{title}</Typography>
      {subtitleError && <Alert severity="warning">{subtitleError}</Alert>}
      {ready ? (
        <Box
          component="video"
          key={id}
          ref={video}
          controls
          autoPlay
          playsInline
          src={'/api/stream?id=' + encodeURIComponent(id)}
          onEnded={stop}
          onError={retry}
          sx={{ width: size, maxHeight: '75vh', background: '#000', alignSelf: 'center' }}
        >
          {subtitle && (
            <track kind="subtitles" src={subtitle} srcLang="en" label="Movie subtitles" />
          )}
        </Box>
      ) : (
        <Alert icon={<CircularProgress size={20} />}>
          Converting your movie. Playback will become available when conversion completes.
        </Alert>
      )}
      <Stack direction="row" spacing={2} sx={{ flexWrap: 'wrap', gap: 1 }}>
        <Button variant="contained" onClick={stop}>
          Stop
        </Button>
        <Button
          disabled={!ready}
          onClick={() =>
            video.current
              ?.requestFullscreen()
              .catch(() => error('Fullscreen is unavailable in this browser.'))
          }
        >
          Fullscreen
        </Button>
        <Select
          size="small"
          value={size}
          onChange={(e) => setSize(e.target.value)}
          inputProps={{ 'aria-label': 'Player display size' }}
        >
          <MenuItem value="100%">Full width</MenuItem>
          <MenuItem value="75%">Medium</MenuItem>
          <MenuItem value="50%">Small</MenuItem>
        </Select>
      </Stack>
    </Stack>
  );
}
