import type { Metadata } from './metadata.ts';

export type User = {
  id: number;
  username: string;
  email: string;
  role: 'admin' | 'viewer';
  mustChange: number;
};

export type Category = { id: string; root: string; name: string };

export type MediaRoot = { id: string; label: string };

export type Movie = {
  id: string;
  root: string;
  category: string;
  folder: string;
  video: string;
  metadata: Metadata;
};

export type Library = { movies: Movie[]; categories: Category[]; roots: MediaRoot[] };

export type Action = (work: () => Promise<void>) => Promise<void>;
