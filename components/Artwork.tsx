'use client';
import { useState } from 'react';
import { Box, Typography } from '@mui/material';

export default function Artwork({
  src,
  title,
  cover = false,
}: {
  src: string;
  title: string;
  cover?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const aspectRatio = cover ? '2/3' : '305/171';
  return failed ? (
    <Box
      sx={{
        aspectRatio,
        bgcolor: '#e8edf1',
        display: 'grid',
        placeItems: 'center',
        color: '#536777',
        p: 2,
        width: '100%',
      }}
    >
      <Typography variant="h5">{title}</Typography>
    </Box>
  ) : (
    <Box
      component="img"
      src={src}
      alt={title}
      onError={() => setFailed(true)}
      sx={{
        width: '100%',
        aspectRatio,
        objectFit: 'contain',
        bgcolor: '#edf0f2',
        display: 'block',
      }}
    />
  );
}
