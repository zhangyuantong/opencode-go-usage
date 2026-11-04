import { Rpc } from "@opencode/plugin/rpc"

export const GoUsage = Rpc.define({
  id: "go-usage",
  methods: {
    snapshot: {
      input: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      output: {
        type: "object",
        additionalProperties: true,
      },
    },
    login: {
      input: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      output: {
        type: "object",
        additionalProperties: true,
      },
    },
    logout: {
      input: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      output: {
        type: "object",
        additionalProperties: true,
      },
    },
  },
  events: {},
})
