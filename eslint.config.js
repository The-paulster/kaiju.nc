const js = require("@eslint/js");

const nodeGlobals = {
	Buffer: "readonly",
	TextDecoder: "readonly",
	TextEncoder: "readonly",
	URL: "readonly",
	URLSearchParams: "readonly",
	__dirname: "readonly",
	__filename: "readonly",
	clearImmediate: "readonly",
	clearInterval: "readonly",
	clearTimeout: "readonly",
	console: "readonly",
	exports: "readonly",
	global: "readonly",
	module: "readonly",
	performance: "readonly",
	process: "readonly",
	queueMicrotask: "readonly",
	require: "readonly",
	setImmediate: "readonly",
	setInterval: "readonly",
	setTimeout: "readonly",
	structuredClone: "readonly"
};

const browserGlobals = {
	ResizeObserver: "readonly",
	acquireVsCodeApi: "readonly",
	cancelAnimationFrame: "readonly",
	document: "readonly",
	getComputedStyle: "readonly",
	performance: "readonly",
	requestAnimationFrame: "readonly",
	window: "readonly"
};

module.exports = [
	js.configs.recommended,
	{
		files: ["src/**/*.js", "test/**/*.js", "l10n/**/*.js"],
		languageOptions: {
			ecmaVersion: 2024,
			sourceType: "commonjs",
			globals: nodeGlobals
		},
		rules: {
			"no-unused-vars": ["error", { args: "none", caughtErrors: "none", ignoreRestSiblings: true }],
			"no-empty": ["error", { allowEmptyCatch: true }],
			"no-constant-condition": ["error", { checkLoops: false }],
			"no-useless-escape": "off",
			"preserve-caught-error": "off"
		}
	},
	{
		files: [
			"src/kaijuCoil/client.js",
			"src/kaijuMachineMode/bindingTable.js",
			"src/kaijuSettings/index.js"
		],
		languageOptions: {
			globals: { ...nodeGlobals, ...browserGlobals }
		}
	},
	{
		// Playwright page.evaluate callbacks reference globals inside the rendered webview.
		files: [
			"test/integration/readme-media.js",
			"test/integration/webviews.js"
		],
		rules: {
			"no-undef": "off"
		}
	}
];
