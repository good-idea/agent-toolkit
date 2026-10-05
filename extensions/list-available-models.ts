import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function listAvailableModels(pi: ExtensionAPI) {
  pi.registerCommand("list-available-models", {
    description: "List the full model IDs of models in the scoped models preferences.",
    handler: async (_args, ctx) => {
      if (ctx.scopedModels.length === 0) {
        ctx.ui.notify("No scoped models configured.", "info");
        return;
      }

      const ids = ctx.scopedModels.map((m) => `${m.model.provider}/${m.model.id}`);
      ctx.ui.notify(ids.join("\n"), "info");
    },
  });
}
