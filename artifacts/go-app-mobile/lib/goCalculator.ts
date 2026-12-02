/** Bounded arithmetic only: no eval, network, code execution or implicit writes. */
export function calculateGoExpression(input:string):number {
  const text=input.replace(/,/g,".").replace(/×/g,"*").replace(/[÷]/g,"/").replace(/−/g,"-").replace(/\s/g,"");
  if(!text||text.length>200)throw Error("Introduce una operación de hasta 200 caracteres.");
  const tokens=text.match(/(?:\d+(?:\.\d*)?|\.\d+)|[()+*/%\-]/g)||[];
  if(tokens.join("")!==text)throw Error("La operación contiene caracteres no válidos.");
  let at=0,depth=0;
  const finite=(v:number)=>{if(!Number.isFinite(v))throw Error("El resultado no es un número finito.");return v;};
  const factor=():number=>{
    if(++depth>32)throw Error("La operación es demasiado compleja.");
    let value:number;
    if(tokens[at]==="+"||tokens[at]==="-"){const sign=tokens[at++];value=(sign==="-"?-1:1)*factor();}
    else if(tokens[at]==="("){at++;value=sum();if(tokens[at++]!==")")throw Error("Revisa los paréntesis.");}
    else {const token=tokens[at++];if(!token||!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(token))throw Error("Completa la operación.");value=Number(token);}
    while(tokens[at]==="%"){at++;value/=100;}
    depth--;return finite(value);
  };
  const product=():number=>{let v=factor();while(tokens[at]==="*"||tokens[at]==="/"){const op=tokens[at++],b=factor();if(op==="/"&&b===0)throw Error("No se puede dividir entre cero.");v=finite(op==="*"?v*b:v/b);}return v;};
  const sum=():number=>{let v=product();while(tokens[at]==="+"||tokens[at]==="-"){const op=tokens[at++],b=product();v=finite(op==="+"?v+b:v-b);}return v;};
  const result=sum();if(at!==tokens.length)throw Error("Completa la operación.");return Number(result.toPrecision(12));
}
