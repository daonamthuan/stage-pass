import type { ReactNode } from 'react';

export default function HomePage(): ReactNode {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-2 p-4 text-center">
      <h1 className="text-4xl font-bold tracking-tight">StagePass</h1>
      <p className="text-lg text-gray-600">Coming soon.</p>
    </main>
  );
}
