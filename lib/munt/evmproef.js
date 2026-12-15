// Testhulp: een nagebootste blockchain in het geheugen (@ethereumjs/vm) met het Kroketpunt-contract.
// Alleen voor tests (devDependencies); de bot zelf laadt dit nooit.
'use strict';

const { Interface } = require('ethers');
const { createVM } = require('@ethereumjs/vm');
const { createAddressFromString, hexToBytes, bytesToHex } = require('@ethereumjs/util');

const NUL = '0x' + '00'.repeat(20);
const STANDAARD_GOD = '0x' + '11'.repeat(20);
const GAS = 10_000_000n;

async function maakEvm(artefact, { god = STANDAARD_GOD } = {}) {
  const abi = new Interface(artefact.abi);
  const vm = await createVM();
  const uitrol = await vm.evm.runCall({ caller: createAddressFromString(god), data: hexToBytes(artefact.bytecode), gasLimit: GAS });
  if (uitrol.execResult.exceptionError) throw new Error('uitrollen mislukt: ' + uitrol.execResult.exceptionError.error);
  const contract = uitrol.createdAddress;

  function reden(r) {
    const terug = bytesToHex(r.execResult.returnValue || new Uint8Array());
    if (terug.startsWith('0x08c379a0')) {
      try { return abi.getAbiCoder().decode(['string'], '0x' + terug.slice(10))[0]; } catch { /* valt terug */ }
    }
    return r.execResult.exceptionError.error || 'fout';
  }

  async function roep(fn, args = [], van = god) {
    const r = await vm.evm.runCall({ caller: createAddressFromString(van), to: contract, data: hexToBytes(abi.encodeFunctionData(fn, args)), gasLimit: GAS });
    if (r.execResult.exceptionError) return { fout: reden(r), transfers: [] };
    const transfers = [];
    for (const log of r.execResult.logs || []) {
      const [, onderwerpen, data] = log;
      const ev = abi.parseLog({ topics: onderwerpen.map((t) => bytesToHex(t)), data: bytesToHex(data) });
      if (ev && ev.name === 'Transfer') transfers.push({ van: ev.args[0].toLowerCase(), naar: ev.args[1].toLowerCase(), bedrag: ev.args[2] });
    }
    return { fout: null, transfers };
  }

  async function lees(fn, args = []) {
    const r = await vm.evm.runCall({ caller: createAddressFromString(god), to: contract, data: hexToBytes(abi.encodeFunctionData(fn, args)), gasLimit: GAS });
    if (r.execResult.exceptionError) throw new Error('lezen mislukt: ' + reden(r));
    const uit = abi.decodeFunctionResult(fn, bytesToHex(r.execResult.returnValue));
    return uit.length === 1 ? (Array.isArray(uit[0]) ? [...uit[0]] : uit[0]) : uit;
  }

  return { vm, abi, god, NUL, contractAdres: contract.toString(), roep, lees };
}

module.exports = { maakEvm, NUL };
