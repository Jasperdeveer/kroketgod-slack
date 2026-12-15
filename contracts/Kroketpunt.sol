// SPDX-License-Identifier: MIT
// Kroketpunt (KROK): de kroketpunten van het genootschap als memecoin op het testnetwerk van Base.
// Geen waarde, geen handel. De Kroket God (eigenaar) zet saldi gelijk aan de ranglijst én boekt elke betaling als eigen overboeking.
pragma solidity >=0.8.20 <0.10.0;

contract Kroketpunt {
    string public constant name = "Kroketpunt";
    string public constant symbol = "KROK";
    uint8 public constant decimals = 0;

    uint256 public totalSupply;
    address public immutable eigenaar;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    address[] private houders;
    mapping(address => bool) private isHouder;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    constructor() {
        eigenaar = msg.sender;
    }

    /// Zet de saldi van deze adressen op deze standen: bijmaken of verbranden, alleen voor de eigenaar.
    function zetSaldi(address[] calldata wie, uint256[] calldata saldo) external {
        require(msg.sender == eigenaar, "alleen de Kroket God");
        require(wie.length == saldo.length, "lijsten ongelijk");
        for (uint256 i = 0; i < wie.length; i++) {
            address a = wie[i];
            require(a != address(0), "nuladres");
            uint256 oud = balanceOf[a];
            uint256 nieuw = saldo[i];
            if (nieuw > oud) {
                totalSupply += nieuw - oud;
                balanceOf[a] = nieuw;
                _noteerHouder(a);
                emit Transfer(address(0), a, nieuw - oud);
            } else if (oud > nieuw) {
                totalSupply -= oud - nieuw;
                balanceOf[a] = nieuw;
                emit Transfer(a, address(0), oud - nieuw);
            }
        }
    }

    /// Boekt betalingen als eigen overboekingen, alleen voor de eigenaar. Heeft de betaler te weinig,
    /// dan wordt eerst het tekort bijgemaakt (Transfer vanaf het nuladres). Bedrag 0 wordt overgeslagen.
    function boek(address[] calldata van, address[] calldata naar, uint256[] calldata bedrag) external {
        require(msg.sender == eigenaar, "alleen de Kroket God");
        require(van.length == naar.length && van.length == bedrag.length, "lijsten ongelijk");
        for (uint256 i = 0; i < van.length; i++) {
            if (bedrag[i] == 0) continue;
            require(van[i] != address(0) && naar[i] != address(0), "nuladres");
            uint256 saldo = balanceOf[van[i]];
            if (saldo < bedrag[i]) {
                uint256 tekort = bedrag[i] - saldo;
                totalSupply += tekort;
                balanceOf[van[i]] = saldo + tekort;
                _noteerHouder(van[i]);
                emit Transfer(address(0), van[i], tekort);
            }
            _verplaats(van[i], naar[i], bedrag[i]);
        }
    }

    /// Elk adres dat ooit iets ontving, één keer.
    function alleHouders() external view returns (address[] memory) {
        return houders;
    }

    function transfer(address naar, uint256 bedrag) external returns (bool) {
        _verplaats(msg.sender, naar, bedrag);
        return true;
    }

    function approve(address wie, uint256 bedrag) external returns (bool) {
        allowance[msg.sender][wie] = bedrag;
        emit Approval(msg.sender, wie, bedrag);
        return true;
    }

    function transferFrom(address van, address naar, uint256 bedrag) external returns (bool) {
        uint256 mag = allowance[van][msg.sender];
        require(mag >= bedrag, "geen toestemming");
        allowance[van][msg.sender] = mag - bedrag;
        _verplaats(van, naar, bedrag);
        return true;
    }

    function _verplaats(address van, address naar, uint256 bedrag) internal {
        require(naar != address(0), "nuladres");
        require(balanceOf[van] >= bedrag, "te weinig kroketpunten");
        balanceOf[van] -= bedrag;
        balanceOf[naar] += bedrag;
        if (bedrag > 0) _noteerHouder(naar);
        emit Transfer(van, naar, bedrag);
    }

    function _noteerHouder(address a) internal {
        if (!isHouder[a]) {
            isHouder[a] = true;
            houders.push(a);
        }
    }
}
