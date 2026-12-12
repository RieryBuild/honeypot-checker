// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

// HoneypotSimulator — injected into an eth_call via state override (code at a
// throwaway address), never deployed. It buys the token through a Uniswap V2
// style router, measures what actually arrived (buy tax), approves, sells
// everything back, and measures what came back (sell tax). Each leg is wrapped
// in try/catch so a reverting sell (the classic honeypot) is reported as data
// instead of reverting the whole call.
//
// stage: 0 = buy and sell both worked
//        1 = buy reverted (trading disabled, anti-bot, max-tx, ...)
//        2 = sell reverted (classic honeypot)
//        3 = buy succeeded but zero tokens arrived (100% buy tax / blocked)
//        4 = approve reverted (cannot sell through the router)
//        5 = getAmountsOut reverted (no usable liquidity path)

interface IERC20 {
    function balanceOf(address account) external view returns (uint256);
}

interface IRouterV2 {
    function getAmountsOut(uint256 amountIn, address[] calldata path)
        external
        view
        returns (uint256[] memory amounts);

    function swapExactETHForTokensSupportingFeeOnTransferTokens(
        uint256 amountOutMin,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external payable;

    function swapExactTokensForETHSupportingFeeOnTransferTokens(
        uint256 amountIn,
        uint256 amountOutMin,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external;
}

contract HoneypotSimulator {
    function check(address router, address token, address wrapped)
        external
        payable
        returns (
            uint8 stage,
            uint256 expectedBought,
            uint256 bought,
            uint256 expectedEthBack,
            uint256 ethBack
        )
    {
        address[] memory buyPath = new address[](2);
        buyPath[0] = wrapped;
        buyPath[1] = token;

        try IRouterV2(router).getAmountsOut(msg.value, buyPath) returns (
            uint256[] memory amounts
        ) {
            expectedBought = amounts[1];
        } catch {
            return (5, 0, 0, 0, 0);
        }

        uint256 balBefore = IERC20(token).balanceOf(address(this));
        try IRouterV2(router)
            .swapExactETHForTokensSupportingFeeOnTransferTokens{value: msg.value}(
            0, buyPath, address(this), block.timestamp + 3600
        ) {} catch {
            return (1, expectedBought, 0, 0, 0);
        }
        bought = IERC20(token).balanceOf(address(this)) - balBefore;
        if (bought == 0) return (3, expectedBought, 0, 0, 0);

        address[] memory sellPath = new address[](2);
        sellPath[0] = token;
        sellPath[1] = wrapped;

        try IRouterV2(router).getAmountsOut(bought, sellPath) returns (
            uint256[] memory amounts
        ) {
            expectedEthBack = amounts[1];
        } catch {
            return (5, expectedBought, bought, 0, 0);
        }

        // Low-level approve: some tokens (USDT-style) return no bool, and a
        // high-level interface call would revert on the empty returndata.
        (bool approveOk, ) = token.call(
            abi.encodeWithSignature("approve(address,uint256)", router, bought)
        );
        if (!approveOk) return (4, expectedBought, bought, expectedEthBack, 0);

        uint256 ethBefore = address(this).balance;
        try IRouterV2(router)
            .swapExactTokensForETHSupportingFeeOnTransferTokens(
            bought, 0, sellPath, address(this), block.timestamp + 3600
        ) {} catch {
            return (2, expectedBought, bought, expectedEthBack, 0);
        }
        ethBack = address(this).balance - ethBefore;
        return (0, expectedBought, bought, expectedEthBack, ethBack);
    }

    receive() external payable {}
}
