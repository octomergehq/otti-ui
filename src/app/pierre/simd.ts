/**
 * WebAssembly with SIMD, which Highlights (Pierre's WebAssembly highlighter) needs: Safari has it from 16.4, Chrome
 * from 91, Firefox from 89.
 */

/** A WebAssembly module with a SIMD instruction. */
export const SIMD_MODULE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);

/** Whether this browser's WebAssembly has SIMD. `validate` compiles nothing, so a policy that refuses WebAssembly
 * allows it: the page asks it for its workers. */
export function validatesSimd(): boolean {
  try {
    return typeof WebAssembly === "object" && WebAssembly.validate(SIMD_MODULE);
  } catch {
    return false;
  }
}

/** Whether WebAssembly with SIMD compiles here: where it has SIMD and the policy allows it. */
export function compilesSimd(): boolean {
  try {
    return typeof WebAssembly === "object" && new WebAssembly.Module(SIMD_MODULE) instanceof WebAssembly.Module;
  } catch {
    return false;
  }
}
