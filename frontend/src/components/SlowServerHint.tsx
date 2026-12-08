import { useEffect, useState } from 'react';

export function SlowServerHint() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 3000);
    return () => clearTimeout(timer);
  }, []);
  return slow ? <span role="status">The server may be waking up. You can stay on this page.</span> : null;
}
