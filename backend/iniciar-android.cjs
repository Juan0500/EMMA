"use strict";
// Inicia un único proceso Node con el puente y el backend de EMMA.
require("./ollama-bridge.cjs").startBridge();
require("./server.cjs");
