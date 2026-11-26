export function boardRows(rows){return rows.flatMap(line=>{const start=line.indexOf('│');return start>=0&&line.indexOf('│',start+1)===start+21?[line.slice(start,start+22)]:[];}).slice(0,20);}
export function solidCells(rows){return boardRows(rows).flatMap((line,r)=>Array.from({length:10},(_,c)=>({r,c})).filter(({c})=>line.slice(1+c*2,3+c*2).includes('█')));}
