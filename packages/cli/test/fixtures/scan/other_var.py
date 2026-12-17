import os
from openai import OpenAI

client = OpenAI(api_key=os.environ["MY_OPENAI_KEY"])
