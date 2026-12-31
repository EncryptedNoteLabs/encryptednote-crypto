// The full application and this minimal build have different module graphs.
// Give the three chunks and two modules their public deployment IDs.
function assignIds(compiler) {
  compiler.hooks.compilation.tap("WorkerIds", compilation => {
    compilation.hooks.beforeModuleIds.tap("WorkerIds", modules => {
      for (const mod of modules) {
        const file = (mod.rootModule ?? mod).resource?.replaceAll("\\", "/");
        if (file?.endsWith("/encryptednote-crypto/dist/index.js")) compilation.chunkGraph.setModuleId(mod, 825);
        if (file?.endsWith("/libsodium-sumo.mjs")) compilation.chunkGraph.setModuleId(mod, 5795);
      }
    });
    compilation.hooks.beforeChunkIds.tap("WorkerIds", chunks => {
      for (const chunk of chunks) {
        const files = Array.from(compilation.chunkGraph.getChunkModulesIterable(chunk), mod =>
          (mod.rootModule ?? mod).resource?.replaceAll("\\", "/")
        );
        if (files.some(file => file?.endsWith("/worker.js"))) chunk.id = 8691;
        if (files.some(file => file?.endsWith("/encryptednote-crypto/dist/index.js"))) chunk.id = 825;
        if (files.some(file => file?.endsWith("/libsodium-sumo.mjs"))) chunk.id = 4337;
        if (chunk.id != null) chunk.ids = [chunk.id];
      }
    });
  });
}

module.exports = {
  outputFileTracingRoot: __dirname,
  webpack(config, { isServer }) {
    if (!isServer) config.plugins.push(assignIds);
    return config;
  },
};
