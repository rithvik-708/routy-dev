import os
import litellm

r = litellm.completion(model="gpt-4o-mini", messages=[{"role": "user", "content": "hi"}])
ok = litellm.completion(model="gpt-4o-mini", messages=[], api_base=os.environ["OPENAI_BASE_URL"])
