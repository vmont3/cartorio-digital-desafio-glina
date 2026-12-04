// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Registro público mínimo para provar que um hash foi ancorado.
/// @dev Não recebe documentos, nomes, CPF ou qualquer dado pessoal.
contract HashAnchor {
    struct Anchor {
        string documentHash;
        bytes32 caseHash;
        string caseId;
        string ruleVersion;
        string destination;
        uint64 anchoredAt;
        address anchoredBy;
    }

    mapping(bytes32 => Anchor) public anchors;

    event HashAnchored(
        string documentHash,
        bytes32 indexed caseHash,
        string caseId,
        string ruleVersion,
        string destination,
        uint256 anchoredAt,
        address indexed anchoredBy
    );

    function anchorHash(
        string calldata documentHash,
        string calldata caseId,
        string calldata ruleVersion,
        string calldata destination
    ) external returns (bytes32 anchorId) {
        require(bytes(documentHash).length == 128, "INVALID_SHA3_512");
        bytes32 caseHash = keccak256(bytes(caseId));
        anchorId = keccak256(abi.encodePacked(documentHash, caseHash));
        require(anchors[anchorId].anchoredAt == 0, "ALREADY_ANCHORED");

        uint64 timestamp = uint64(block.timestamp);
        anchors[anchorId] = Anchor(
            documentHash,
            caseHash,
            caseId,
            ruleVersion,
            destination,
            timestamp,
            msg.sender
        );

        emit HashAnchored(
            documentHash,
            caseHash,
            caseId,
            ruleVersion,
            destination,
            timestamp,
            msg.sender
        );
    }
}
