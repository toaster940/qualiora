@ui @components @payment
Feature: Demo card payment

  Background:
    Given I open the UI component lab
    When I open the demo payment link
    Then the demo payment page opens in a new tab
    When I pay with the demo card
    Then the payment page prompts me to enter an OTP

  Scenario: A valid OTP completes payment after three seconds
    When I submit payment OTP "123456"
    Then a separate payment status popup shows the spinner for three seconds before success

  Scenario: An incorrect OTP keeps the payment pending verification
    When I submit payment OTP "000000"
    Then the payment page prompts me to enter an OTP
    And the payment OTP is rejected
