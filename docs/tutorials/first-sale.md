# Your first sale on a local Rona

In this lesson you start Rona on your own computer, open a till and sell one bottle. All people, products and money are made up, and nothing leaves your computer. You need [Node.js 24](https://nodejs.org/) and a copy of this repository on the branch `build/platform`.

## 1. Start Rona

In the folder of the repository, run:

```sh
npm ci
npm run platform:build
npm run platform:dev -- --dist
```

The last command needs up to 25 seconds. Then it prints an address that starts with `http://localhost:5173`. Leave it running.

## 2. Sign in as a cashier

Open this address in your browser:

    http://localhost:5173/__dev/login?as=cashier&market=MY

You see the page **Today** of a cashier in Malaysia. If the words are not in English, choose English at the bottom of the menu. This way in exists only on your computer. On a real site people sign in with a key and a code.

## 3. Open the till

1. Press **Open the till**.
2. Type `200` under **Cash in the drawer**. That is the money the drawer starts with.
3. Press **Open the till** again.

The page now says **Till 1**, and below it the store, Bangsar.

## 4. Sell a bottle

1. Press **Pagi 30 ml**. The basket shows one bottle for RM 119.00.
2. Press **Take payment**.
3. The customer hands you a note of 200. Press **RM 200.00**. Rona shows **Change RM 81.00**.
4. Press **Complete sale**.

You see **Sale complete**, the number **R-000001** and the receipt.

## 5. Find the sale again

Press **Next sale**, then **Orders** in the menu. Your sale stands at the top, done and paid.

That was a whole sale: Rona took the bottle out of the stock, wrote the payment to the till and booked both. Press Ctrl and C where you started Rona to stop it. Everything you did is forgotten, so you can start the lesson again.

## Where to go next

- [All commands and reads](../platform/CONTRACTS.md) that the screens use
- [Contribute a change](../../CONTRIBUTING.md)
- [The design guide](../build/DESIGN.md)
