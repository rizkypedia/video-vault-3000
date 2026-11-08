export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { initializePlayback } = await import('./services/playback');
    const { recoverInterruptedScan } = await import('./DB/catalog');
    // Deployment runs one Node server per data volume.
    recoverInterruptedScan();
    await initializePlayback();
  }
}
