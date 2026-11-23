/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@ticker-tribes/shared"],
  webpack: (config, { webpack }) => {
    config.resolve.fallback = { fs: false, net: false, tls: false };
    // wagmi's connectors barrel pulls in the Base Account connector, whose Coinbase SDK imports an optional
    // x402 packages we do not install or use. Ignore them so the wallet pages build.
    config.plugins.push(new webpack.IgnorePlugin({ resourceRegExp: /^@x402\// }));
    return config;
  },
};

module.exports = nextConfig;
