const paymentForm = document.querySelector('#payment-form');
const cardFields = paymentForm.querySelector('fieldset');
const otpDialog = document.querySelector('#otp-dialog');
const resultDialog = document.querySelector('#payment-result');
const closeResult = document.querySelector('#close-result');
const otpForm = document.querySelector('#otp-form');
const spinner = document.querySelector('#payment-spinner');
const message = document.querySelector('#payment-message');

paymentForm.addEventListener('submit', (event) => {
  event.preventDefault();
  otpForm.reset();
  otpDialog.showModal();
});

document.querySelector('#cancel-otp').addEventListener('click', () => otpDialog.close());

resultDialog.addEventListener('cancel', (event) => {
  if (closeResult.hidden) event.preventDefault();
});

otpForm.addEventListener('submit', (event) => {
  event.preventDefault();
  otpDialog.close();
  cardFields.disabled = true;
  paymentForm.reset();
  otpForm.reset();
  spinner.hidden = false;
  message.textContent = 'Processing payment…';
  resultDialog.showModal();

  setTimeout(() => {
    spinner.hidden = true;
    message.textContent = 'Payment successful';
    closeResult.hidden = false;
  }, 3000);
});
