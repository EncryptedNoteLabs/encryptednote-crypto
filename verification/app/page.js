"use client";

// The build needs a worker entry. This page is never served.
export default function Page() {
  return <button onClick={() => new Worker(new URL("../worker.js", import.meta.url))}>Run</button>;
}
