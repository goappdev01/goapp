const units = ["cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve"];
const small = [...units, "diez", "once", "doce", "trece", "catorce", "quince", "dieciseis",
  "diecisiete", "dieciocho", "diecinueve", "veinte"];
const tens = ["treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
const hundreds = ["ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos",
  "seiscientos", "setecientos", "ochocientos", "novecientos"];
const unit = (value: string) => units.indexOf(/^(?:un|una)$/.test(value) ? "uno" : value);

function belowHundred(value: string): number | undefined {
  const ordinary = small.indexOf(value);
  if (ordinary !== -1) return ordinary;
  if (unit(value) === 1) return 1;
  if (value.startsWith("veinti")) {
    const n = unit(value.slice(6));
    if (n > 0) return 20 + n;
  }
  const [ten = "", one, ...rest] = value.split(" y ");
  const decade = tens.indexOf(ten);
  if (decade === -1 || rest.length) return undefined;
  const n = one === undefined ? 0 : unit(one);
  return n >= 0 ? (decade + 3) * 10 + n : undefined;
}

function belowThousand(value: string): number | undefined {
  if (value === "cien") return 100;
  const [first = "", ...rest] = value.split(" ");
  const hundred = hundreds.indexOf(first);
  if (hundred === -1) return belowHundred(value);
  const remainder = rest.length ? belowHundred(rest.join(" ")) : 0;
  if (remainder !== undefined) return (hundred + 1) * 100 + remainder;
}

function spokenInteger(value: string): number | undefined {
  const parts = value.split(/\bmil\b/);
  if (parts.length === 1) return belowThousand(value);
  if (parts.length !== 2) return undefined;
  const left = parts[0]!.trim(), right = parts[1]!.trim();
  const thousands = left ? belowThousand(left) : 1;
  const remainder = right ? belowThousand(right) : 0;
  if (thousands !== undefined && thousands > 0 && remainder !== undefined) return thousands * 1000 + remainder;
}

function amount(input: string, previous?: string): string | undefined {
  const value = input.trim().replace(/^€\s*/, "").replace(/\s*(?:€|euros?|personas?)$/, "");
  if (previous && /^(?:el )?resultado(?: anterior)?$/.test(value)) return previous;
  if (/^[+-]?\d{1,3}(?:\.\d{3})+,\d+$/.test(value)) return value.replace(/\./g, "");
  if (/^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(value)) return value.replace(".", ",");
  const negative = value.startsWith("menos ");
  const [whole = "", fraction, ...rest] = value.replace(/^menos /, "").split(/\s+(?:coma|punto)\s+/);
  if (rest.length) return undefined;
  const integer = /^\d+$/.test(whole) ? whole : spokenInteger(whole);
  if (integer === undefined) return undefined;
  if (fraction === undefined) return (negative ? "-" : "") + integer;
  const digits = fraction.split(" ").map(part => /^\d+$/.test(part) ? part : unit(part));
  const decimal = digits.every(digit => digit !== -1) ? digits.join("") : spokenInteger(fraction);
  if (decimal !== undefined) return (negative ? "-" : "") + integer + "," + decimal;
}

const wrap = (number: string) => "(" + number + ")";
const operators: Record<string, string> = { mas: "+", menos: "−", por: "×", "multiplicado por": "×", entre: "÷", "dividido entre": "÷" };

function operands(inputs: string[], previous?: string): string[] | undefined {
  const numbers = inputs.map(value => amount(value, previous));
  if (numbers.every((number): number is string => number !== undefined)) return numbers;
}

function interpret(text: string, previous?: string): string[] {
  const percent = /^(.+?)\s*(?:%|por ciento)\s+de\s+(.+)$/.exec(text);
  if (percent) {
    const numbers = operands(percent.slice(1), previous);
    if (numbers) return [wrap(numbers[0]! + "%") + "×" + wrap(numbers[1]!)];
  }

  const ordered = /^(divide|resta|multiplica) (.+?) (entre|por|de|a) (.+)$/.exec(text);
  if (ordered) {
    const [, command, left, separator, right] = ordered;
    const numbers = operands([left!, right!], previous)?.map(wrap);
    if (numbers && command === "resta" && (separator === "de" || separator === "a")) return [numbers.reverse().join("−")];
    if (numbers && command === "divide" && (separator === "entre" || separator === "por")) return [numbers.join("÷")];
    if (numbers && command === "multiplica" && separator === "por") return [numbers.join("×")];
  }

  const list = /^(suma|multiplica|resta|divide) (.+)$/.exec(text);
  if (list) {
    const [, command, raw] = list;
    // Keep an expressed tens-and-units numeral together before splitting an operand list.
    const normalized = raw!.replace(/\b(treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa) y (un[oa]?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)\b/g,
      (match) => String(spokenInteger(match)));
    const chunks = normalized.split(/\s+y\s+|,\s+|;\s*/);
    const numbers = operands(chunks, previous)?.map(wrap);
    if (numbers?.length === 2 && (command === "resta" || command === "divide")) {
      const op = command === "resta" ? "−" : "÷";
      return [...new Set([numbers.join(op), numbers.slice().reverse().join(op)])];
    }
    if (numbers && numbers.length > 1 && (command === "suma" || command === "multiplica")) {
      const op = command === "suma" ? "+" : "×";
      const other = operands(normalized.replace(/(\d),(?=\d)/g, "$1, ").split(/\s+y\s+|,\s+|;\s*/), previous);
      return [...new Set([numbers.join(op), (other?.map(wrap) ?? numbers).join(op)])];
    }
  }

  const binary = /^(.+?) (mas|menos|multiplicado por|dividido entre|por|entre) (.+)$/.exec(text);
  if (binary) {
    const numbers = operands([binary[1]!, binary[3]!], previous);
    if (numbers) return [numbers.map(wrap).join(operators[binary[2]!])];
  }
  throw Error("Indica la operación completa, por ejemplo «suma 125, 87 y 43».");
}

/** Maps a bounded Spanish request to the existing calculator's expression grammar. */
export function parseGoCalculatorRequest(input: string, previous?: string): string[] {
  if (input.length > 200) throw Error("Introduce una operación de hasta 200 caracteres.");
  if (/^[\d\s.,()+*/%×÷−-]+$/.test(input)) return [input];
  const text = input.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/gu, "").trim()
    .replace(/^[¿¡]+|[?!]+$/g, "").trim().replace(/\.$/, "").replace(/\s+/g, " ")
    .replace(/^(?:(?:cuanto (?:es|son|da)|cual es|calcula|dime cuanto es)\s+)(?:el |la )?/, "");
  if (/^[\d\s.,()+*/%×÷−-]+$/.test(text)) return [text];
  const ambiguous = /(?<![\d.,])\d{1,3}\.\d{3}(?![\d.,])/g;
  if ([...text.matchAll(ambiguous)].length > 1) throw Error("Aclara qué puntos indican decimales y cuáles separan los millares.");
  const grouping = text.replace(ambiguous, value => value.replace(".", ""));
  return grouping === text ? interpret(text, previous) : [...new Set([...interpret(text, previous), ...interpret(grouping, previous)])];
}
