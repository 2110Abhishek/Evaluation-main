import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { FormButton } from '~/components/FormButton';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { PasswordInputBox } from '~/components/ui/PasswordInputBox';
import { useAuth } from '~/context/AuthContext';
import { errorMessage } from '~/lib/api';

export const Login = () => {
	const [email, setEmail] = useState('');
	const [password, setPassword] = useState('');
	const [isLoading, setIsLoading] = useState<boolean>(false);
	const navigate = useNavigate();
	const { login } = useAuth();

	const submitHandler = async () => {
		if (!email || !password) {
			toast.error('Please Fill all the Fields');
			return;
		}
		setIsLoading(true);
		try {
			await login(email, password);
			toast.success('Login Successful');
			navigate('/chats');
		} catch (error) {
			toast.error(errorMessage(error, 'Invalid Credentials'));
		} finally {
			setIsLoading(false);
		}
	};

	return (
		<form
			className='flex flex-col gap-4'
			onSubmit={(e) => {
				e.preventDefault();
				submitHandler();
			}}
		>
			<div id='email1'>
				<Label>Email</Label>
				<Input type='email' placeholder='Enter Your Email' onChange={(e) => setEmail(e.target.value)} />
			</div>

			<PasswordInputBox title='Password' name='password' id='password' placeholder='Password' required value={password} onChange={(e) => setPassword(e.target.value)} />

			<FormButton text='Sign In' type='submit' isLoading={isLoading} />
		</form>
	);
};
