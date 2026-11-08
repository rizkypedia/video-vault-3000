# Project Guidelines

## General
- Follow the existing project architecture.
- Prefer simple, maintainable and clean solutions.
- Avoid unnecessary dependencies.
- Use clean architecture to ensure Seperation of concerns

## Development Workflow
- Inspect existing code before making changes.
- Write tests for new functionality.
- Run relevant tests before finishing.

## Code Quality
- Handle errors explicitly.
- Avoid duplicating existing logic.
- Do not introduce unrelated changes.
- Follow the repository's ESLint flat configuration and Prettier configuration for all TypeScript and TSX code.
- Write readable, expanded code: use two-space indentation, semicolons, single quotes, trailing commas, and a 100-character print width. Use braces around control flow and one variable declaration per statement; do not compress multiple statements onto one line.
- Follow the configured TypeScript and React Hooks rules, use consistent type imports, and handle promises explicitly.
- Run `npm run lint` and `npm run format:check` before finishing code changes. Resolve all lint errors and warnings; do not disable rules to bypass failures.
- Use `npm run lint:fix` for automatic lint fixes and `npm run format` for formatting, then rerun the checks.


## Developing with React / Vue / Typescript

Rules of Code seperation:

- Code that concerns UI are saved under components and ends with .tsx
- Reusable codes such as helper or utilities saved under util and ends with .ts
- Code handling different API clients saved it under client e. g. client/hubspot_client.ts
- Seperate codes handling api calls to a different folder e. g. api
- Seperate codes handling databases access, calls and queries and save it under DB.  

## Handling node versions

Make sure to always use the node version 25, before installing node packages. Nvm is already installed and it can be used.

Check node version

```
node -v
```


Using node 25

```
nvm use 25
```

if the version does not exists install it through

```
nvm install 25
```

## Reading brainstorm / concept

When reading `docs/brainstorm` or `docs/concept` runs,interview me instead of brainstorming:

- Ask interactively. Skip questions that depend on unanswered ones.
- Cover edge cases: invalid input, errors, concurrency, permissions, rollback.
- Look up facts in the code yourself. Ask me only for decisions.
- Stop when nothing is left assumed, then list the decisions.
