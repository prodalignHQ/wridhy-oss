import XLSX from 'xlsx'
const rows=[['Date','Narration','Chq./Ref.No.','Value Dt','Withdrawal Amt.','Deposit Amt.','Closing Balance']]
let bal=482300
for (const [d,n,w,c] of [[2,'UPI-SWIGGY-BANGALORE DINNER',740,0],[3,'UPI-ZOMATO-LUNCH ORDER',520,0],[5,'POS AMAZON PAY INDIA',2399,0],[6,'UPI-UBER INDIA TRIP',310,0],[7,'UPI-MYNTRA SPORTSWEAR',3290,0],[8,'NEFT CR-ACME CONSULTING FEE',0,25000],[9,'UPI-FLIPKART GROCERY',1145,0],[10,'ACH-HOTSTAR ANNUAL PLAN',1499,0],[11,'UPI-RAPIDO RIDE PASS',2500,0]]) {
  bal+=c-w; const ds=String(d).padStart(2,'0')+'/12/26'
  rows.push([ds,n,String(100000+d),ds,w||'',c||'',bal])
}
const wb=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),'Statement')
XLSX.writeFile(wb,'HDFC_Statement_Dec2026.xlsx')
