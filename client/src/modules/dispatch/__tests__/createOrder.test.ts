import {
  buildOrderFromCart,
  validateCustomerDetails,
} from '../createOrder';

describe('order checkout helpers', () => {
  it('requires a valid name and mobile number', () => {
    expect(validateCustomerDetails({ buyerName: 'A', contactNumber: '123' })).toEqual({
      buyerName: 'Enter your full name.',
      contactNumber: 'Enter a valid mobile number (11 digits).',
    });
  });

  it('builds a pending order using the checkout details and pricing', () => {
    const order = buildOrderFromCart(
      { id: 'store-1', name: 'Campus Store' },
      [{ productId: 'item-1', name: 'Notebook', unitPrice: 40, quantity: 2 }],
      { totalProductCost: 80, convenienceFee: 25, totalAmount: 105 },
      'Science Complex Drop Hub',
      { buyerName: 'Student Buyer', contactNumber: '09123456789' },
    );

    expect(order).toMatchObject({
      status: 'PENDING',
      storeId: 'store-1',
      storeName: 'Campus Store',
      buyerName: 'Student Buyer',
      contactNumber: '09123456789',
      deliveryAddress: 'Science Complex Drop Hub',
      totalProductCost: 80,
      convenienceFee: 25,
      totalAmount: 105,
    });
    expect(order.id).toMatch(/^ERR-/);
    expect(order.items).toEqual([
      { productId: 'item-1', name: 'Notebook', unitPrice: 40, quantity: 2 },
    ]);
  });
});
