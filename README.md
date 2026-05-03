# Floe Agent Working Capital Prototype

Minimal Node.js + TypeScript backend that simulates an AI agent making paid
API calls with a Floe-style working capital facility.

## What It Does

- Runs an Express server.
- Accepts `POST /agent-task` with `{ "task": "..." }`.
- Interprets the task and chooses one of four circuits:
  - Single paid API call.
  - Credit check before paid API call.
  - Multiple paid API calls in a loop, stopping when credit is low.
  - Floe credit-line request and manual lend-offer match.
- Simulates x402-style `HTTP 402 Payment Required` behavior before returning paid API data.
- Simulates Floe-style fixed-rate credit with in-memory lend offers, loans,
  collateral, repayment, renewal, and loan-health checks.

This is not wired to Base contracts yet. The code keeps the same action
boundaries you would replace with AgentKit actions or contract calls.

## Install

```bash
npm install
```

Optional OpenAI support:

```bash
cp .env.example .env
```

Then set `OPENAI_API_KEY` in `.env`. If no key is present, the app uses a dummy paid API response so the prototype still works.

## Run

```bash
npm run dev
```

Server defaults to:

```text
http://localhost:3000
```

## Endpoints

### `POST /agent-task`

```bash
curl -X POST http://localhost:3000/agent-task \
  -H "Content-Type: application/json" \
  -d '{"task":"summarize this with a single API call"}'
```

Try a credit-check circuit:

```bash
curl -X POST http://localhost:3000/agent-task \
  -H "Content-Type: application/json" \
  -d '{"task":"do this safely and check credit first"}'
```

Try a loop circuit:

```bash
curl -X POST http://localhost:3000/agent-task \
  -H "Content-Type: application/json" \
  -d '{"task":"run multiple paid calls in a loop"}'
```

Try a Floe credit-line circuit:

```bash
curl -X POST http://localhost:3000/agent-task \
  -H "Content-Type: application/json" \
  -d '{"task":"borrow 5000 USDC from Floe for 30 days against WETH"}'
```

Response shape:

```json
{
  "result": "...",
  "creditUsed": 3,
  "remainingCredit": 47,
  "steps": [
    "Agent received task",
    "Checking credit",
    "Calling API"
  ]
}
```

### `GET /credit-status`

```bash
curl http://localhost:3000/credit-status
```

### Floe Action Endpoints

#### `GET /floe/intent-book`

Returns simulated lend offers.

```bash
curl http://localhost:3000/floe/intent-book
```

#### `POST /floe/requestcredit`

Agent-friendly wrapper that queries the intent book for compatible lend offers.

```bash
curl -X POST http://localhost:3000/floe/requestcredit \
  -H "Content-Type: application/json" \
  -d '{
    "principal": 5000,
    "collateralAsset": "WETH",
    "collateralAmount": 1.5,
    "maxAprBps": 1200,
    "durationDays": 30
  }'
```

#### `POST /floe/manualmatchcredit`

Creates the borrow-side counter-intent and matches a selected lend offer.

```bash
curl -X POST http://localhost:3000/floe/manualmatchcredit \
  -H "Content-Type: application/json" \
  -d '{
    "offerId": "lend-usdc-weth-30d-1050",
    "request": {
      "principal": 5000,
      "collateralAsset": "WETH",
      "collateralAmount": 1.5,
      "maxAprBps": 1200,
      "durationDays": 30
    }
  }'
```

#### `GET /floe/checkcreditstatus`

Returns health, remaining balance, interest, LTV, and time to maturity.

```bash
curl http://localhost:3000/floe/checkcreditstatus
```

#### `POST /floe/repaycredit`

Repays the active loan. Omit `amount` for full repayment.

```bash
curl -X POST http://localhost:3000/floe/repaycredit \
  -H "Content-Type: application/json" \
  -d '{}'
```

#### `POST /floe/renewcreditline`

Repays the active loan, then opens a new line from the best compatible offer.

```bash
curl -X POST http://localhost:3000/floe/renewcreditline \
  -H "Content-Type: application/json" \
  -d '{
    "principal": 5000,
    "collateralAsset": "WETH",
    "collateralAmount": 1.5,
    "maxAprBps": 1200,
    "durationDays": 30
  }'
```

### `POST /repay`

```bash
curl -X POST http://localhost:3000/repay \
  -H "Content-Type: application/json" \
  -d '{"amount":10}'
```

## How The Agent Works

The agent uses simple keyword-based decision making:

- Tasks containing `loop` or `multiple` use Circuit 3.
- Tasks containing `credit`, `budget`, or `safe` use Circuit 2.
- Everything else uses Circuit 1.

Each paid API call generates a random cost between `1` and `5` simulated USDC.

## How x402 Is Simulated

Real x402 flows use `HTTP 402 Payment Required` to indicate that a resource must be paid for before the response is returned.

This prototype simulates that flow inside `ensurePaid()`:

1. The paid API reports a simulated `402 Payment Required`.
2. `simulateX402Payment(cost)` runs.
3. The wallet borrows simulated USDC.
4. The request continues and returns the API response.

No blockchain transaction is created. The payment layer is only an abstraction boundary.

## What Floe Is Simulating

Floe-style credit is represented by a simple in-memory wallet plus an intent
book:

```ts
{
  walletAddress: "0xAgent...",
  chain: "base-mainnet-sim",
  usdcBalance: 0,
  creditLimit: 0,
  used: 0,
  collateral: {
    WETH: 2,
    cbBTC: 0.05
  }
}
```

When the agent opens a credit line, simulated USDC is transferred to the
wallet. When a paid API call needs funds, the app spends against that line. If
the next spend would exceed the line, the API call is blocked. `/floe/repaycredit`
repays the simulated loan and releases collateral.

Because the wallet is in memory, restarting the server resets the credit state.
