#!/usr/bin/env bun
import * as readline from "node:readline";
import { Agent } from "./core";

const NAME = "Trillion";

async function main() {
  const agent = new Agent(NAME);
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  console.log(`${NAME} is up. Type a message and press enter. Ctrl+C to quit.\n`);

  const askNext = () => {
    rl.question("you> ", async (input) => {
      const trimmed = input.trim();
      if (!trimmed) {
        askNext();
        return;
      }

      process.stdout.write(`${NAME}> `);
      try {
        await agent.respond(trimmed, (token) => process.stdout.write(token));
        process.stdout.write("\n\n");
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        process.stdout.write(`\n[${NAME} couldn't reach the model: ${message}]\n\n`);
      }
      askNext();
    });
  };

  askNext();

  rl.on("close", () => {
    console.log(`\n${NAME} out.`);
    process.exit(0);
  });
}

main();
