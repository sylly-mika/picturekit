import "@testing-library/jest-dom/vitest";
import { act } from "@testing-library/react";

// Mark this as an act environment so React 19 does not warn that act(...) is not configured.
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.stubGlobal("act", act);
