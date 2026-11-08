function timestamp(value: string) {
  const parts = /^(\d{2,}):([0-5]\d):([0-5]\d),(\d{3})$/.exec(value);
  if (!parts) {
    throw new Error('Invalid SRT timestamp');
  }
  return (
    Number(parts[1]) * 3600000 +
    Number(parts[2]) * 60000 +
    Number(parts[3]) * 1000 +
    Number(parts[4])
  );
}

export function toVtt(srt: string) {
  const normalized = srt
    .replace(/^\uFEFF/, '')
    .replace(/\r/g, '')
    .trim();
  if (!normalized) {
    throw new Error('Empty SRT subtitles');
  }
  const cues = normalized.split(/\n\s*\n/).map((block) => {
    const lines = block.split('\n');
    if (!/^\d+$/.test(lines[0]) || lines.length < 3) {
      throw new Error('Invalid SRT cue');
    }
    const timing = /^(\S+) --> (\S+)$/.exec(lines[1]);
    if (!timing || timestamp(timing[2]) <= timestamp(timing[1])) {
      throw new Error('Invalid SRT cue timing');
    }
    return [lines[0], lines[1].replace(/,/g, '.'), ...lines.slice(2)].join('\n');
  });
  return 'WEBVTT\n\n' + cues.join('\n\n') + '\n';
}
