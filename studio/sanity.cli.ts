import { defineCliConfig } from "sanity/cli";
import { dataset, projectId, studioHost } from "./env";

export default defineCliConfig({
  api: { projectId, dataset },
  // `studioHost` define la URL (*.sanity.studio); `appId` identifica la app desplegada
  // (asignado por Sanity en el primer deploy).
  studioHost,
  deployment: {
    appId: "zebgntnk38hv2lmwc3dqxl1h",
  },
});
