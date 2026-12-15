// Compileert contracts/Kroketpunt.sol naar lib/munt/Kroketpunt.json (abi + bytecode).
// Alleen nodig na een wijziging aan het contract; de server gebruikt het vastgelegde artefact.
// Run: node scripts/munt-compileer.js   (solc is een devDependency)
'use strict';

const fs = require('fs');
const path = require('path');

const BRON_PAD = path.join(__dirname, '..', 'contracts', 'Kroketpunt.sol');
const ARTEFACT_PAD = path.join(__dirname, '..', 'lib', 'munt', 'Kroketpunt.json');
const EVM_VERSIE = 'cancun';

function compileer(bron) {
  const solc = require('solc');
  const invoer = {
    language: 'Solidity',
    sources: { 'Kroketpunt.sol': { content: bron } },
    settings: {
      evmVersion: EVM_VERSIE,
      optimizer: { enabled: true, runs: 200 },
      outputSelection: { '*': { Kroketpunt: ['abi', 'evm.bytecode.object'] } },
    },
  };
  const uit = JSON.parse(solc.compile(JSON.stringify(invoer)));
  const meldingen = (uit.errors || []).map((e) => `${e.severity}: ${e.formattedMessage}`);
  if (meldingen.length) throw new Error('Compileren gaf meldingen:\n' + meldingen.join('\n'));
  const c = uit.contracts['Kroketpunt.sol'].Kroketpunt;
  return { abi: c.abi, bytecode: '0x' + c.evm.bytecode.object, solc: solc.version(), evmVersion: EVM_VERSIE };
}

if (require.main === module) {
  const { abi, bytecode, solc, evmVersion } = compileer(fs.readFileSync(BRON_PAD, 'utf8'));
  const artefact = { naam: 'Kroketpunt', solc, evmVersion, abi, bytecode };
  fs.mkdirSync(path.dirname(ARTEFACT_PAD), { recursive: true });
  fs.writeFileSync(ARTEFACT_PAD, JSON.stringify(artefact, null, 2) + '\n');
  console.log(`Artefact geschreven: ${path.relative(process.cwd(), ARTEFACT_PAD)} (${(bytecode.length - 2) / 2} bytes)`);
}

module.exports = { compileer, BRON_PAD, ARTEFACT_PAD, EVM_VERSIE };
