---
title: Import your first statement
summary: Add a bank account, upload a statement file and check what came in.
order: 2
---

This takes about five minutes. You need Wridhy running and open in your browser, and one statement file downloaded from your bank.

## Before you start: get the right file

Download a statement from your bank's net banking site in one of these formats.

| Account | Formats Wridhy reads |
| --- | --- |
| HDFC savings account | Excel or CSV (**not PDF**) |
| HDFC credit card | Excel or CSV (**not PDF**) |
| ICICI savings account | PDF, CSV or Excel (.xls) |
| ICICI credit card | PDF or CSV |

Upload the file as the bank gave it to you. Editing it first can stop Wridhy from recognising it.

Using another bank? It is not supported yet. A developer can [add one](../customization/parsers.md).

## 1. Open Statements

Choose **Statements** in the sidebar, then **Upload Statement**.

![The Statements page with the Upload Statement button outlined](images/import-statement/01-statements.png)

## 2. Add the account

Wridhy needs to know which account a statement belongs to. The first time, choose **Add Account**.

![The upload window saying no accounts were found, with Add Account outlined](images/import-statement/02-no-account.png)

Choose the type of account. The screenshots follow a savings account; a credit card works the same way.

![The choice between Savings Account and Credit Card](images/import-statement/03-account-type.png)

Choose your bank.

![The list of banks: HDFC Bank and ICICI Bank](images/import-statement/04-bank.png)

Enter the first four and last four digits of the account number, and a name you will recognise. If your bank locks its PDF statements with a password, you can save it here too. Then choose **Next**.

![The account details form filled in, with Next outlined](images/import-statement/05-account-details.png)

Check the details and choose **Done**.

![The review screen with Done outlined](images/import-statement/06-review.png)

## 3. Upload the file

Drag your statement onto the box, or click the box to pick the file.

![The upload window with the drop area outlined](images/import-statement/07-drop-file.png)

If a PDF is locked and you have not saved its password, Wridhy asks for it now.

## 4. Check the preview, then import

Nothing is saved yet. Compare a few rows with your statement: dates, amounts, and whether money came in (**Credit**) or went out (**Debit**).

1. **Tag to month** is the month this statement counts towards. Wridhy picks the month of the latest transaction. Change it if that is wrong.
2. Choose **Confirm Import**.

![The preview of nine transactions, with the month and Confirm Import outlined](images/import-statement/08-preview.png)

## 5. See what came in

The statement appears under **Import History**. Choose **9 imported** (your number will differ) to list its transactions.

![Import History with the imported transactions expanded](images/import-statement/09-history.png)

Open **Transactions** to see them with the categories Wridhy assigned. Click a category to change it.

![The Transactions page listing the imported rows with their categories](images/import-statement/10-transactions.png)

## If something goes wrong

### Some rows were skipped

Importing the same transactions twice does no harm. Wridhy skips a row when the account already has one with the same date, amount and description. Choose **skipped** to see which rows and why. This is normal when two statements overlap.

![A second import of the same file, with every row skipped as a duplicate](images/import-statement/11-duplicates.png)

### "Unable to parse statement"

![The error shown for a file that is not a statement](images/import-statement/12-unreadable.png)

Check these, in order:

1. The account you picked is the one the statement is for, with the right bank and type.
2. The file is in a format listed [above](#before-you-start-get-the-right-file). An HDFC PDF will not work, even though the upload window mentions PDF.
3. The file is the original download, not one you have opened and saved again.

### I imported into the wrong account

On **Statements**, use the bin icon on that row. It deletes the statement and every transaction it added. Then upload the file again with the right account.
