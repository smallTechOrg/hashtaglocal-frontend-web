import { useEffect, useRef } from "react";

/** Whether the component is still on screen, to ask after a slow answer. */
export function useMounted() {
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return mounted;
}
