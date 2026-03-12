# DaveTronic Encabulator

This project is intended as a demonstration of vide code project setup and usage of the openai api. It should:

- Introduce high-level tooling (Astro+) for practical usage
- Provide legible demostration of 3 functions for AI API access:
  - Text completion
  - Zod structured rows with subject, fact, confidence.
  - Tool calls to report_fact, flag_disruption 
- Scaffold future endevours 

App loop is this:
- Validity of openai key is checked.
- User selects "Subject" from drop-down or input
- User pastes or types "Input" in textarea
- User selects one of 3 functions
- Function is called with log and spinner 
  - Facts are deduced about subject
- Output is appended to output area. 

Constraints

- Build with astro
- Get openai key from dotenv
- Provide legible explainations for code
- Use sweet, tiki vapour wave styling, with LOTs of lasers and 
- Use react for logic
- Keep core legible functions are seperate files
- Persist with local storage. Provide clear button.


