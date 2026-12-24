// Sample data shared by the capture scripts. No dependencies: manual.mjs imports the pages too.

// Last month, so every date is in the past whenever this runs
const now = new Date()
const month = new Date(now.getFullYear(), now.getMonth() - 1, 1)
const mm = String(month.getMonth() + 1).padStart(2, '0')
const yy = String(month.getFullYear()).slice(2)
export const fileName = `HDFC_Statement_${month.toLocaleString('en-US', { month: 'short' })}${month.getFullYear()}.xlsx`

export function statementRows() {
  const rows = [['Date', 'Narration', 'Chq./Ref.No.', 'Value Dt', 'Withdrawal Amt.', 'Deposit Amt.', 'Closing Balance']]
  let balance = 82300
  for (const [day, narration, out, incoming] of [
    [1, 'NEFT CR-ACME TECHNOLOGIES SALARY', 0, 145000],
    [2, 'UPI-SWIGGY-BANGALORE DINNER', 740, 0],
    [3, 'UPI-ZOMATO-LUNCH ORDER', 520, 0],
    [5, 'POS AMAZON PAY INDIA', 2399, 0],
    [6, 'UPI-UBER INDIA TRIP', 310, 0],
    [7, 'UPI-MYNTRA SPORTSWEAR', 3290, 0],
    [9, 'UPI-FLIPKART GROCERY', 1145, 0],
    [10, 'ACH-HOTSTAR ANNUAL PLAN', 1499, 0],
    [11, 'UPI-RAPIDO RIDE PASS', 250, 0],
  ]) {
    balance += incoming - out
    const date = `${String(day).padStart(2, '0')}/${mm}/${yy}`
    rows.push([date, narration, String(100000 + day), date, out || '', incoming || '', balance])
  }
  return rows
}

