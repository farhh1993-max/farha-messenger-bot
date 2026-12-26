function stamp() {
  return new Date().toISOString();
}

function write(level, message, extra) {
  const line = `[${stamp()}] ${level} ${message}`;
  if (extra === undefined) {
    console.log(line);
    return;
  }
  console.log(line, typeof extra === 'string' ? extra : JSON.stringify(extra));
}

export const log = {
  info: (message, extra) => write('INFO ', message, extra),
  warn: (message, extra) => write('WARN ', message, extra),
  error: (message, extra) => write('ERROR', message, extra),
};
