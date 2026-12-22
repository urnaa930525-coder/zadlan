import { handle } from "../../lib/core.mjs";

export default (request) => handle("voices", request, process.env);
export const config = { path: "/api/voices" };
