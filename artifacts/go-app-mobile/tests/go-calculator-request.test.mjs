import test from "node:test";
import assert from "node:assert/strict";
import { calculateGoExpression } from "../lib/goCalculator.ts";
import { parseGoCalculatorRequest } from "../lib/goCalculatorRequest.ts";

function results(text, previous) {
  return parseGoCalculatorRequest(text, previous).map(calculateGoExpression);
}

test("Spanish spoken and numeric forms of the requested examples share the existing arithmetic", () => {
  for (const [spoken, result] of [
    ["¿Cuánto es el 21 % de 350 euros?", 73.5],
    ["calcula el veintiuno por ciento de trescientos cincuenta euros", 73.5],
    ["Suma 125, 87 y 43.", 255],
    ["divide doscientos cincuenta euros entre seis personas", 41.6666666667],
    ["Divide €250 entre 6", 41.6666666667],
    ["Suma treinta y cinco y dos", 37],
    ["dos coma cero cinco por cuatro", 8.2],
    ["multiplica el resultado por dos", 147],
    ["cuánto es (2+3)×4", 20],
  ]) assert.deepEqual(results(spoken, "73,5"), [result], spoken);
});

test("ambiguities stay as separate choices, with no silent choice of order or separator", () => {
  assert.deepEqual(results("divide 250 y 6"), [41.6666666667, 0.024]);
  assert.deepEqual(results("resta 3 y 10"), [-7, 7]);
  assert.deepEqual(results("suma 125,87 y 43"), [168.87, 255]);
  assert.deepEqual(parseGoCalculatorRequest("divide 1.250 euros entre dos"), ["(1,250)÷(2)", "(1250)÷(2)"]);
  assert.deepEqual(results("divide 1.250,50 euros entre dos"), [625.25]);
});

test("incomplete requests and non-arithmetic content never produce an operation", () => {
  for (const invalid of ["divide 250 entre", "paga 250 y avísame", "eval(alert(1))", "multiplica el resultado por seis"]) {
    assert.throws(() => parseGoCalculatorRequest(invalid), /operación completa/);
  }
  assert.throws(() => results("divide 250 entre cero"), /dividir entre cero/);
  assert.throws(() => parseGoCalculatorRequest("1".repeat(201)), /200 caracteres/);
});
