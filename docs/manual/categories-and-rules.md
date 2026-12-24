---
title: Fix categories and write rules
summary: Correct a category once, and have Wridhy get it right from then on.
order: 5
---

Wridhy gives each imported transaction a category using rules. When it gets one wrong, fix it and, if it will happen again, make a rule.

## 1. Change one category

On **Transactions**, click the category on a row and pick another. You can also search, or create a new one from the same list.

![The category list open on a transaction](images/categories-and-rules/01-pick-category.png)

To change several at once, tick their boxes first, then change the category on one of them.

## 2. Turn the change into a rule

Right after a change, a message offers **Create rule**.

![The message after changing a category, with Create rule outlined](images/categories-and-rules/02-rule-offer.png)

The match and category are filled in for you. **Shorten the match to the part that repeats**, such as the shop's name, so that next month's payment matches too. Then choose **Create Rule**.

![The new rule window filled in from the change](images/categories-and-rules/03-rule-from-change.png)

## 3. Manage your rules

Open **Rules**.

1. **New Rule** adds one from scratch.
2. **Re-apply Rules** runs your rules over transactions that have **no category yet**. It does not change ones already categorised.

![The Rules page with New Rule and Re-apply Rules outlined](images/categories-and-rules/04-rules.png)

A rule can look at the **Description** or the **Amount**. For descriptions, **Contains** is usually what you want, and capital letters make no difference. **Matching Transactions** shows what a rule would catch before you save it.

![A rule matching SWIGGY, with the matching transaction listed](images/categories-and-rules/05-new-rule.png)

Your rules always run before the default ones. Among your own, a lower priority number runs first. You can edit, switch off or delete any rule, including the defaults.

## 4. Add a category

Under **Categories**, choose **New Category**. The type decides how the money is counted, so choose it with care.

| Type | Use it for | Counted as |
| --- | --- | --- |
| Expense | Shopping, food, bills | Spending |
| Investment / Savings | Mutual funds, deposits | Wealth, not spending |
| Income | Salary, interest | Earnings |
| Transfer | Moving money between your own accounts, paying a card bill | Neither |

![The New Category window](images/categories-and-rules/06-new-category.png)

## If something goes wrong

### My spending looks far too high

A credit card bill paid from your bank account is probably counted as an expense, on top of the card's own purchases. Give that payment a **Transfer** category and make a rule for it.

### A new rule changed nothing

Rules apply to new and uncategorised transactions. For ones that already have a category, change them on the Transactions page.

### A category cannot be deleted

Those with a lock are needed for the reports. When you delete any other, Wridhy asks where its transactions should go.
