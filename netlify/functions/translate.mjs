import { handle } from "../../lib/core.mjs";

export default (request) => handle("translate", request, process.env);
export const config = { path: "/api/translate" };
